import * as SQLite from 'expo-sqlite';
import rawCatalog from '@nutra/catalog/foods.json';
import { localDateString, validateCatalog, type CatalogData } from '@nutra/core';
import {
  MIGRATION_V1_SQL,
  MIGRATION_V2_SQL,
  MIGRATION_V3_SQL,
  MIGRATION_V4_SQL,
  SCHEMA_VERSION,
} from './schema';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let upgradePromise: Promise<void> | null = null;
let appliedSchemaVersion = 0;
let cachedCatalog: CatalogData | null = null;

export function getBundledCatalog(): CatalogData {
  if (!cachedCatalog) {
    cachedCatalog = validateCatalog(rawCatalog);
  }
  return cachedCatalog;
}

async function seedCatalogIfNeeded(db: SQLite.SQLiteDatabase): Promise<void> {
  const catalog = getBundledCatalog();
  const now = Date.now();

  await db.withTransactionAsync(async () => {
    for (const food of catalog.base) {
      await db.runAsync(
        `INSERT INTO foods
          (id, name, emoji, k, p, c, f, category, preparation, aliases_json, source_json, barcode, is_custom, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           emoji = excluded.emoji,
           k = excluded.k,
           p = excluded.p,
           c = excluded.c,
           f = excluded.f,
           category = excluded.category,
           preparation = excluded.preparation,
           aliases_json = excluded.aliases_json,
           source_json = excluded.source_json,
           updated_at = excluded.updated_at
         WHERE foods.is_custom = 0`,
        [
          food.id,
          food.name,
          food.emoji,
          food.k,
          food.p,
          food.c,
          food.f,
          food.category ?? null,
          food.preparation ?? null,
          food.aliases ? JSON.stringify(food.aliases) : null,
          food.source ? JSON.stringify(food.source) : null,
          food.barcode ?? null,
          now,
        ],
      );

      if (food.portions?.length) {
        for (let i = 0; i < food.portions.length; i++) {
          const portion = food.portions[i];
          await db.runAsync(
            `INSERT INTO food_portions (id, food_id, label, grams, url, is_custom)
             VALUES (?, ?, ?, ?, ?, 0)
             ON CONFLICT(id) DO UPDATE SET
               label = excluded.label,
               grams = excluded.grams,
               url = excluded.url
             WHERE food_portions.is_custom = 0`,
            [`${food.id}-ref-${i}`, food.id, portion.label, portion.grams, portion.url ?? null],
          );
        }
      }
    }

    // Ensure at least one default goal exists
    const goalCount = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM goal_history',
    );
    if (!goalCount || goalCount.count === 0) {
      await db.runAsync(
        `INSERT INTO goal_history (effective_date, name, k, p, c, f, water, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [localDateString(), 'Mi espacio', 2200, 140, 260, 67, 2500, now],
      );
    }
  });
}

async function ensureColumn(
  db: SQLite.SQLiteDatabase,
  table: string,
  column: string,
  definition: string,
): Promise<void> {
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) {
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function ensureSchema(db: SQLite.SQLiteDatabase): Promise<void> {
  // All statements are idempotent (CREATE TABLE/INDEX IF NOT EXISTS), so running all
  // guarantees every table exists even if user_version was bumped during Fast Refresh.
  await db.execAsync(MIGRATION_V1_SQL);
  await db.execAsync(MIGRATION_V2_SQL);
  await db.execAsync(MIGRATION_V3_SQL);
  await db.execAsync(MIGRATION_V4_SQL);
  await ensureColumn(db, 'foods', 'image_url', 'TEXT');
  await ensureColumn(db, 'foods', 'unit', "TEXT DEFAULT 'g'");
  await ensureColumn(db, 'diary_entries', 'image_url', 'TEXT');
  await ensureColumn(db, 'custom_recipes', 'image_url', 'TEXT');
  await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  appliedSchemaVersion = SCHEMA_VERSION;
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync('nutra.db');
  }
  const db = await dbPromise;
  if (appliedSchemaVersion < SCHEMA_VERSION) {
    if (!upgradePromise) {
      upgradePromise = (async () => {
        await ensureSchema(db);
        await seedCatalogIfNeeded(db);
      })().finally(() => {
        upgradePromise = null;
      });
    }
    await upgradePromise;
  }
  return db;
}
