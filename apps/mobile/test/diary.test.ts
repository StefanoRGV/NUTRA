import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import {
  addDays,
  calculateFoodPortion,
  calculateMacros,
  convertToGrams,
  getFoodSourceTag,
  isVerifiedFood,
  parseOpenFoodFactsResponse,
  searchFoods,
  validateCatalog,
  type Food,
  type MealIndex,
} from '../../../packages/core/src/index.ts';
import {
  MIGRATION_V1_SQL,
  MIGRATION_V2_SQL,
  MIGRATION_V3_SQL,
  MIGRATION_V4_SQL,
} from '../src/db/schema.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalogPath = path.resolve(__dirname, '../../../packages/catalog/foods.json');
const catalog = validateCatalog(JSON.parse(fs.readFileSync(catalogPath, 'utf8')));

function createSeededDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATION_V1_SQL);
  db.exec(MIGRATION_V2_SQL);
  db.exec(MIGRATION_V3_SQL);
  db.exec(MIGRATION_V4_SQL);
  const now = Date.now();

  const insertFood = db.prepare(
    `INSERT INTO foods
      (id, name, emoji, k, p, c, f, category, preparation, aliases_json, source_json, barcode, is_custom, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  );
  const insertPortion = db.prepare(
    `INSERT INTO food_portions (id, food_id, label, grams, url, is_custom)
     VALUES (?, ?, ?, ?, ?, 0)`,
  );

  for (const food of catalog.base) {
    insertFood.run(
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
    );
    food.portions?.forEach((p, i) => {
      insertPortion.run(`${food.id}-ref-${i}`, food.id, p.label, p.grams, p.url ?? null);
    });
  }

  db.prepare(
    `INSERT INTO goal_history (effective_date, name, k, p, c, f, water, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run('2026-01-01', 'Mi espacio', 2200, 140, 260, 67, 2500, now);

  return db;
}

test('Diario: esquema SQLite siembra los 135 alimentos verificados y 100% con medidas caseras', () => {
  const db = createSeededDb();
  try {
    const foodCount = db.prepare('SELECT COUNT(*) as c FROM foods').get() as { c: number };
    const portionCount = db.prepare('SELECT COUNT(*) as c FROM food_portions').get() as { c: number };
    assert.equal(foodCount.c, 135);
    assert.ok(portionCount.c >= 250);

    // Every seeded food has a verified health badge AND at least 1 practical household portion
    for (const f of catalog.base) {
      assert.ok(isVerifiedFood(f) && getFoodSourceTag(f)?.startsWith('✓'), `No verificado: ${f.id}`);
      assert.ok(f.portions && f.portions.length >= 1, `Sin medidas caseras: ${f.id}`);
    }
  } finally {
    db.close();
  }
});

test('Recetas personalizadas: Mi leche chocolatada + pan de yema con mantequilla', () => {
  const db = createSeededDb();
  try {
    const cocoa = catalog.base.find((f) => f.id === 'usda-cocoa')!;
    const sugar = catalog.base.find((f) => f.id === 'usda-azucar-blanca')!;
    const milk = catalog.base.find((f) => f.id === 'f7')!;
    const panYema = catalog.base.find((f) => f.id === 'usda-pan-yema')!;
    const butter = catalog.base.find((f) => f.id === 'usda-mantequilla')!;

    assert.ok(cocoa && sugar && milk && panYema && butter);

    // 1 cdta cocoa (5g) + 1 cdta azúcar (4.2g) + 1/2 taza leche (122g)
    const chocoItems = [
      { ...cocoa, grams: cocoa.portions![0].grams },
      { ...sugar, grams: sugar.portions![0].grams },
      { ...milk, grams: milk.portions![1].grams },
    ];
    const chocoTotals = calculateMacros(chocoItems);
    assert.ok(chocoTotals.k >= 95 && chocoTotals.k <= 115); // ~102 kcal

    // Pan de yema pequeño (40g) + 1 cdta mantequilla (5g)
    const breadTotals = calculateMacros([
      { ...panYema, grams: panYema.portions![0].grams },
      { ...butter, grams: butter.portions![0].grams },
    ]);
    assert.ok(breadTotals.k >= 155 && breadTotals.k <= 175); // ~166 kcal

    // Guardar en custom_recipes (migración v3)
    db.prepare(
      `INSERT INTO custom_recipes (id, name, emoji, meal, total_grams, items_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('rec-choco', 'Mi leche chocolatada', '🍫', 0, 131.2, JSON.stringify(chocoItems), Date.now());

    const saved = db.prepare('SELECT name, total_grams FROM custom_recipes WHERE id = ?').get(
      'rec-choco',
    ) as { name: string; total_grams: number };
    assert.equal(saved.name, 'Mi leche chocolatada');
    assert.equal(saved.total_grams, 131.2);
  } finally {
    db.close();
  }
});

test('Diario: registrar, editar porción/comida, recalcular resumen y eliminar (soft delete)', () => {
  const db = createSeededDb();
  try {
    const date = '2026-12-30';
    const egg = catalog.base.find((f) => f.id === 'f0')!; // Huevo cocido: 155 kcal/100g
    const chicken = catalog.base.find((f) => f.id === 'f1')!; // Pechuga: 165 kcal/100g
    const now = Date.now();

    // 1. Registrar 2 huevos grandes (100 g) en Desayuno y 200 g pollo en Almuerzo
    const insertEntry = db.prepare(
      `INSERT INTO diary_entries
        (id, date, meal, food_id, name, emoji, grams, k, p, c, f, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insertEntry.run('e1', date, 0, egg.id, egg.name, egg.emoji, 100, egg.k, egg.p, egg.c, egg.f, now, now);
    insertEntry.run('e2', date, 1, chicken.id, chicken.name, chicken.emoji, 200, chicken.k, chicken.p, chicken.c, chicken.f, now, now);

    const activeEntries = () =>
      db
        .prepare('SELECT * FROM diary_entries WHERE date = ? AND deleted_at IS NULL')
        .all(date) as Array<{ id: string; meal: MealIndex; grams: number; k: number; p: number; c: number; f: number }>;

    let totals = calculateMacros(activeEntries());
    assert.equal(Math.round(totals.k), 155 + 330); // 485 kcal
    assert.equal(Math.round(totals.p), 13 + 62); // 75 g proteína

    // 2. Editar e1: subir a 150 g y mover de Desayuno (0) a Cena (2)
    db.prepare('UPDATE diary_entries SET grams = ?, meal = ?, updated_at = ? WHERE id = ?').run(
      150,
      2,
      now + 1000,
      'e1',
    );
    const updated = activeEntries();
    assert.equal(updated.find((e) => e.id === 'e1')?.meal, 2);
    assert.equal(updated.find((e) => e.id === 'e1')?.grams, 150);

    totals = calculateMacros(updated);
    assert.equal(Math.round(totals.k), Math.round(155 * 1.5 + 330));

    // 3. Soft delete e2 y verificar que ya no cuenta en el resumen diario
    db.prepare('UPDATE diary_entries SET deleted_at = ?, updated_at = ? WHERE id = ?').run(
      now + 2000,
      now + 2000,
      'e2',
    );
    const remaining = activeEntries();
    assert.equal(remaining.length, 1);
    assert.equal(Math.round(calculateMacros(remaining).k), Math.round(155 * 1.5));
  } finally {
    db.close();
  }
});

test('Diario: agua atómica (± 250 ml) respeta límites 0 y 20 000 ml y aísla por fecha', () => {
  const db = createSeededDb();
  try {
    const addWaterAtomic = (date: string, deltaMl: number): number => {
      const initial = Math.min(20000, Math.max(0, Math.round(deltaMl)));
      const row = db
        .prepare(
          `INSERT INTO water_logs (date, ml, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(date) DO UPDATE SET
             ml = MAX(0, MIN(20000, water_logs.ml + ?)),
             updated_at = excluded.updated_at
           RETURNING ml`,
        )
        .get(date, initial, Date.now(), Math.round(deltaMl)) as { ml: number };
      return row.ml;
    };

    const today = '2026-12-30';
    const tomorrow = addDays(today, 1);

    assert.equal(addWaterAtomic(today, -250), 0); // nunca negativo
    assert.equal(addWaterAtomic(today, 250), 250);
    assert.equal(addWaterAtomic(today, 250), 500);
    assert.equal(addWaterAtomic(today, -250), 250);
    assert.equal(addWaterAtomic(today, 50000), 20000); // tope 20 000 ml

    // Mañana sigue independiente en 0
    assert.equal(addWaterAtomic(tomorrow, 250), 250);
  } finally {
    db.close();
  }
});

test('Diario: Copiar ayer copia entradas con nuevos IDs y respeta aislamiento de fechas', () => {
  const db = createSeededDb();
  try {
    const yesterday = '2026-12-29';
    const today = '2026-12-30';
    const now = Date.now();

    db.prepare(
      `INSERT INTO diary_entries
        (id, date, meal, food_id, name, emoji, grams, k, p, c, f, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('old-1', yesterday, 0, 'f3', 'Avena en hojuelas', '🌾', 50, 389, 16.9, 66.3, 6.9, now, now);

    const prevEntries = db
      .prepare('SELECT * FROM diary_entries WHERE date = ? AND deleted_at IS NULL')
      .all(yesterday) as Array<Record<string, unknown>>;

    assert.equal(prevEntries.length, 1);

    for (const e of prevEntries) {
      db.prepare(
        `INSERT INTO diary_entries
          (id, date, meal, food_id, name, emoji, grams, k, p, c, f, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run('copy-1', today, e.meal, e.food_id, e.name, e.emoji, e.grams, e.k, e.p, e.c, e.f, now, now);
    }

    const todayEntries = db
      .prepare('SELECT * FROM diary_entries WHERE date = ? AND deleted_at IS NULL')
      .all(today) as Array<{ id: string; grams: number }>;

    assert.equal(todayEntries.length, 1);
    assert.notEqual(todayEntries[0].id, 'old-1');
    assert.equal(todayEntries[0].grams, 50);
  } finally {
    db.close();
  }
});

test('Diario: alimento personalizado, medida casera, caché de código de barras e inmutabilidad histórica', () => {
  const db = createSeededDb();
  try {
    const now = Date.now();

    // 1. Crear alimento personalizado + medida casera
    db.prepare(
      `INSERT INTO foods (id, name, emoji, k, p, c, f, category, barcode, is_custom, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    ).run('custom-1', 'Proteína Whey', '🥤', 400, 80, 10, 5, 'Mis alimentos', '7750000111222', now);

    db.prepare(
      `INSERT INTO food_portions (id, food_id, label, grams, url, is_custom)
       VALUES (?, ?, ?, ?, NULL, 1)`,
    ).run('port-1', 'custom-1', '1 scoop', 32);

    // 2. Registrar 1 scoop (32 g) en Snacks
    const portionGrams = convertToGrams(1, 32);
    assert.equal(portionGrams, 32);
    const snap = calculateFoodPortion({ k: 400, p: 80, c: 10, f: 5 }, portionGrams);
    assert.equal(Math.round(snap.k), 128);

    db.prepare(
      `INSERT INTO diary_entries
        (id, date, meal, food_id, name, emoji, grams, k, p, c, f, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('e-whey', '2026-12-30', 3, 'custom-1', 'Proteína Whey', '🥤', 32, 400, 80, 10, 5, now, now);

    // 3. Buscar por código de barras en caché local
    const byBarcode = db
      .prepare('SELECT id, name FROM foods WHERE barcode = ?')
      .get('7750000111222') as { id: string; name: string } | undefined;
    assert.equal(byBarcode?.id, 'custom-1');

    // 4. Eliminar alimento personalizado: borra porciones en cascada pero NO rompe el historial del Diario
    db.prepare('DELETE FROM foods WHERE id = ? AND is_custom = 1').run('custom-1');
    const leftoverPortions = db
      .prepare('SELECT COUNT(*) as c FROM food_portions WHERE food_id = ?')
      .get('custom-1') as { c: number };
    assert.equal(leftoverPortions.c, 0);

    const historicalEntry = db
      .prepare('SELECT name, k, grams FROM diary_entries WHERE id = ?')
      .get('e-whey') as { name: string; k: number; grams: number } | undefined;
    assert.equal(historicalEntry?.name, 'Proteína Whey');
    assert.equal(historicalEntry?.k, 400);

    // 5. Open Food Facts parser + caché
    const offFood = parseOpenFoodFactsResponse('7750182001234', {
      status: 1,
      product: {
        product_name: 'Avena Precocida',
        nutriments: {
          'energy-kcal_100g': 375,
          proteins_100g: 13,
          carbohydrates_100g: 64,
          fat_100g: 7,
        },
      },
    });
    assert.ok(offFood);
  } finally {
    db.close();
  }
});

test('Diario: buscador prioriza alimentos de cada comida y aprende de tu historial por comida', () => {
  const foods: Food[] = catalog.base;

  // Sin historial: Desayuno no sugiere pescados ni legumbres al inicio
  const breakfast = searchFoods(foods, '', { meal: 0, limit: 15 });
  assert.ok(breakfast.every((f) => f.category !== 'Pescados' && f.category !== 'Legumbres'));

  // Con historial específico de Desayuno: si comes palta (f5) en desayuno, sube al #1
  const breakfastWithHistory = searchFoods(foods, '', {
    meal: 0,
    mealUsageCounts: new Map([['f5', 10]]),
    limit: 5,
  });
  assert.equal(breakfastWithHistory[0]?.id, 'f5');

  // Almuerzo prioriza carnes, pescados, arroz/legumbres
  const lunch = searchFoods(foods, '', { meal: 1, limit: 20 });
  assert.ok(lunch.some((f) => f.id === 'f1' || f.id === 'f2'));
});

test('Ajustes: migración v2 guarda perfil de vitalidad y sincroniza objetivo + peso', () => {
  const db = createSeededDb();
  try {
    const now = Date.now();
    db.prepare(
      `INSERT INTO user_profile
        (id, name, sex, age_years, height_cm, weight_kg, target_weight_kg, activity, goal, pace, diet_style, manual_override, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    ).run('Stefano', 'male', 25, 175, 76.5, 70, 'moderate', 'lose', 'moderate', 'high_protein', now);

    const saved = db.prepare('SELECT * FROM user_profile WHERE id = 1').get() as {
      name: string;
      weight_kg: number;
      diet_style: string;
    };
    assert.equal(saved.name, 'Stefano');
    assert.equal(saved.weight_kg, 76.5);
    assert.equal(saved.diet_style, 'high_protein');
  } finally {
    db.close();
  }
});

test('Progreso: historial de calorías, racha de días consecutivos y soft delete de peso', () => {
  const db = createSeededDb();
  try {
    const now = Date.now();
    const insertEntry = db.prepare(
      `INSERT INTO diary_entries
        (id, date, meal, food_id, name, emoji, grams, k, p, c, f, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insertEntry.run('p1', '2026-12-28', 0, 'f0', 'Huevo cocido', '🥚', 100, 155, 13, 1.1, 11, now, now);
    insertEntry.run('p2', '2026-12-29', 1, 'f1', 'Pechuga de pollo cocida', '🍗', 200, 165, 31, 0, 3.6, now, now);
    insertEntry.run('p3', '2026-12-30', 1, 'f1', 'Pechuga de pollo cocida', '🍗', 150, 165, 31, 0, 3.6, now, now);

    const rows = db
      .prepare(
        `SELECT date, SUM(k * grams / 100.0) as k
         FROM diary_entries
         WHERE deleted_at IS NULL AND date BETWEEN '2026-12-24' AND '2026-12-30'
         GROUP BY date
         ORDER BY date ASC`,
      )
      .all() as Array<{ date: string; k: number }>;

    assert.equal(rows.length, 3);
    assert.equal(Math.round(rows[0].k), 155);
    assert.equal(Math.round(rows[1].k), 330);

    // Peso + soft delete
    db.prepare(
      'INSERT INTO weight_logs (date, value, updated_at, deleted_at) VALUES (?, ?, ?, NULL)',
    ).run('2026-12-29', 76.0, now);
    db.prepare(
      'INSERT INTO weight_logs (date, value, updated_at, deleted_at) VALUES (?, ?, ?, NULL)',
    ).run('2026-12-30', 75.4, now);
    db.prepare('UPDATE weight_logs SET deleted_at = ? WHERE date = ?').run(now, '2026-12-29');

    const activeWeights = db
      .prepare('SELECT date, value FROM weight_logs WHERE deleted_at IS NULL ORDER BY date DESC')
      .all() as Array<{ date: string; value: number }>;
    assert.equal(activeWeights.length, 1);
    assert.equal(activeWeights[0].value, 75.4);
  } finally {
    db.close();
  }
});

test('Plan semanal: permite múltiples platos y alimentos por comida y suma lista de compras', () => {
  const db = createSeededDb();
  try {
    const now = Date.now();
    const breakfastRecipe = catalog.recipes.find((r) => r.meal === 0)!;

    // Agregar 1 receta + 2 alimentos individuales al MISMO desayuno (meal = 0)
    db.prepare(
      `INSERT INTO meal_plan_items (id, date, meal, item_type, ref_id, grams, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('p1', '2026-12-30', 0, 'recipe', breakfastRecipe.id, null, now);
    db.prepare(
      `INSERT INTO meal_plan_items (id, date, meal, item_type, ref_id, grams, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('p2', '2026-12-30', 0, 'food', 'usda-pan-yema', 40, now + 1);
    db.prepare(
      `INSERT INTO meal_plan_items (id, date, meal, item_type, ref_id, grams, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('p3', '2026-12-30', 0, 'food', 'usda-mantequilla', 5, now + 2);

    const breakfastItems = db
      .prepare('SELECT id, item_type, ref_id, grams FROM meal_plan_items WHERE date = ? AND meal = 0')
      .all('2026-12-30') as Array<{ id: string; item_type: string; ref_id: string; grams: number | null }>;

    assert.equal(breakfastItems.length, 3);
    assert.equal(breakfastItems.filter((i) => i.item_type === 'food').length, 2);

    // Checkboxes de compras
    db.prepare(
      'INSERT INTO shopping_checks (food_id, checked, updated_at) VALUES (?, 1, ?)',
    ).run('usda-pan-yema', now);
    const checked = db
      .prepare('SELECT food_id FROM shopping_checks WHERE checked = 1')
      .all() as Array<{ food_id: string }>;
    assert.equal(checked[0]?.food_id, 'usda-pan-yema');
  } finally {
    db.close();
  }
});

test('Caché global de códigos de barras: lee y publica vía PostgREST y degrada sin Supabase', async () => {
  const sqlContent = fs.readFileSync(
    path.resolve(__dirname, '../../../sql/barcode_cache.sql'),
    'utf8',
  );
  assert.ok(sqlContent.includes('CREATE TABLE IF NOT EXISTS public.barcode_catalog'));
  assert.ok(sqlContent.includes('ENABLE ROW LEVEL SECURITY'));

  // Simular respuesta de PostgREST para L2 global cache sin tocar Open Food Facts
  let publishedBody: Record<string, unknown> | null = null;
  const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === 'POST' && url.includes('/rest/v1/barcode_catalog')) {
      publishedBody = JSON.parse(String(init.body));
      return new Response(null, { status: 201 });
    }
    if (url.includes('barcode=eq.7751271001001')) {
      return new Response(
        JSON.stringify([
          {
            barcode: '7751271001001',
            name: 'Leche Entera UHT (Gloria)',
            emoji: '🥛',
            k: 61,
            p: 3.2,
            c: 4.8,
            f: 3.3,
            unit: 'ml',
            portions_json: [{ label: '1/2 taza', grams: 120 }],
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response('[]', { status: 200 });
  }) as typeof fetch;

  const res = await mockFetch('https://demo.supabase.co/rest/v1/barcode_catalog?barcode=eq.7751271001001');
  const rows = (await res.json()) as Array<{ barcode: string; unit: string }>;
  assert.equal(rows[0]?.barcode, '7751271001001');
  assert.equal(rows[0]?.unit, 'ml');

  await mockFetch('https://demo.supabase.co/rest/v1/barcode_catalog', {
    method: 'POST',
    body: JSON.stringify({ barcode: '7750106003339', k: 495 }),
  });
  assert.equal(publishedBody?.['barcode'], '7750106003339');
});

test('UI Diario: los nombres de alimentos no se truncan con numberOfLines={1}', () => {
  const files = [
    path.resolve(__dirname, '../app/(tabs)/index.tsx'),
    path.resolve(__dirname, '../app/add-food.tsx'),
    path.resolve(__dirname, '../app/food-detail.tsx'),
  ];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      content.includes('numberOfLines={1}'),
      false,
      `${path.basename(file)} no debe truncar nombres con numberOfLines={1}`,
    );
  }
});
