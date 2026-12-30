import {
  addDays,
  localDateString,
  recentDates,
  type ActivityLevel,
  type BiologicalSex,
  type DailyGoal,
  type DiaryEntry,
  type DietStyle,
  type Food,
  type FoodPortion,
  type FoodUnit,
  type GoalMode,
  type GoalPace,
  type MacroTotals,
  type MealIndex,
  type UserProfile,
  type WeightLog,
} from '@nutra/core';
import { getDatabase } from './client';

export interface DiaryDayState {
  date: string;
  entries: DiaryEntry[];
  waterMl: number;
  goal: DailyGoal;
}

interface FoodRow {
  id: string;
  name: string;
  emoji: string;
  k: number;
  p: number;
  c: number;
  f: number;
  category: string | null;
  preparation: string | null;
  aliases_json: string | null;
  source_json: string | null;
  barcode: string | null;
  image_url: string | null;
  unit: string | null;
  is_custom: number;
}

function mapFoodRow(row: FoodRow, portions?: FoodPortion[]): Food {
  return {
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    k: row.k,
    p: row.p,
    c: row.c,
    f: row.f,
    unit: row.unit === 'ml' ? ('ml' as FoodUnit) : 'g',
    category: row.category ?? undefined,
    preparation: row.preparation ?? undefined,
    aliases: row.aliases_json ? JSON.parse(row.aliases_json) : undefined,
    source: row.source_json ? JSON.parse(row.source_json) : undefined,
    barcode: row.barcode ?? undefined,
    imageUrl: row.image_url ?? undefined,
    isCustom: row.is_custom === 1,
    portions,
  };
}

export function generateId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getEffectiveGoal(date: string): Promise<DailyGoal> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    effective_date: string;
    name: string;
    k: number;
    p: number;
    c: number;
    f: number;
    water: number;
  }>(
    `SELECT effective_date, name, k, p, c, f, water
     FROM goal_history
     WHERE effective_date <= ?
     ORDER BY effective_date DESC
     LIMIT 1`,
    [date],
  );

  if (row) {
    return {
      effectiveDate: row.effective_date,
      name: row.name,
      k: row.k,
      p: row.p,
      c: row.c,
      f: row.f,
      water: row.water,
    };
  }

  return {
    effectiveDate: date,
    name: 'Mi espacio',
    k: 2200,
    p: 140,
    c: 260,
    f: 67,
    water: 2500,
  };
}

export async function saveDailyGoal(goal: DailyGoal): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO goal_history (effective_date, name, k, p, c, f, water, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(effective_date) DO UPDATE SET
       name = excluded.name,
       k = excluded.k,
       p = excluded.p,
       c = excluded.c,
       f = excluded.f,
       water = excluded.water,
       updated_at = excluded.updated_at`,
    [goal.effectiveDate, goal.name, goal.k, goal.p, goal.c, goal.f, goal.water, Date.now()],
  );
}

export async function getDiaryDay(date: string): Promise<DiaryDayState> {
  const db = await getDatabase();
  const [entryRows, waterRow, goal] = await Promise.all([
    db.getAllAsync<{
      id: string;
      date: string;
      meal: MealIndex;
      food_id: string;
      name: string;
      emoji: string;
      image_url: string | null;
      grams: number;
      k: number;
      p: number;
      c: number;
      f: number;
      created_at: number;
      updated_at: number;
    }>(
      `SELECT id, date, meal, food_id, name, emoji, image_url, grams, k, p, c, f, created_at, updated_at
       FROM diary_entries
       WHERE date = ? AND deleted_at IS NULL
       ORDER BY created_at ASC`,
      [date],
    ),
    db.getFirstAsync<{ ml: number }>('SELECT ml FROM water_logs WHERE date = ?', [date]),
    getEffectiveGoal(date),
  ]);

  const entries: DiaryEntry[] = entryRows.map((row) => ({
    id: row.id,
    date: row.date,
    meal: row.meal,
    foodId: row.food_id,
    name: row.name,
    emoji: row.emoji,
    imageUrl: row.image_url ?? undefined,
    grams: row.grams,
    k: row.k,
    p: row.p,
    c: row.c,
    f: row.f,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  return {
    date,
    entries,
    waterMl: waterRow?.ml ?? 0,
    goal,
  };
}

export async function getDiaryEntryById(id: string): Promise<DiaryEntry | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    id: string;
    date: string;
    meal: MealIndex;
    food_id: string;
    name: string;
    emoji: string;
    image_url: string | null;
    grams: number;
    k: number;
    p: number;
    c: number;
    f: number;
    created_at: number;
    updated_at: number;
  }>(
    `SELECT id, date, meal, food_id, name, emoji, image_url, grams, k, p, c, f, created_at, updated_at
     FROM diary_entries
     WHERE id = ? AND deleted_at IS NULL`,
    [id],
  );
  if (!row) return null;
  return {
    id: row.id,
    date: row.date,
    meal: row.meal,
    foodId: row.food_id,
    name: row.name,
    emoji: row.emoji,
    imageUrl: row.image_url ?? undefined,
    grams: row.grams,
    k: row.k,
    p: row.p,
    c: row.c,
    f: row.f,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function addWater(date: string, deltaMl: number): Promise<number> {
  if (!Number.isFinite(deltaMl) || deltaMl === 0) {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ ml: number }>('SELECT ml FROM water_logs WHERE date = ?', [
      date,
    ]);
    return row?.ml ?? 0;
  }
  const db = await getDatabase();
  const initial = Math.min(20000, Math.max(0, Math.round(deltaMl)));
  const row = await db.getFirstAsync<{ ml: number }>(
    `INSERT INTO water_logs (date, ml, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET
       ml = MAX(0, MIN(20000, water_logs.ml + ?)),
       updated_at = excluded.updated_at
     RETURNING ml`,
    [date, initial, Date.now(), Math.round(deltaMl)],
  );
  return row?.ml ?? initial;
}

export async function addDiaryEntry(
  entry: Omit<DiaryEntry, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO diary_entries
      (id, date, meal, food_id, name, emoji, image_url, grams, k, p, c, f, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.id,
      entry.date,
      entry.meal,
      entry.foodId,
      entry.name,
      entry.emoji,
      entry.imageUrl ?? null,
      entry.grams,
      entry.k,
      entry.p,
      entry.c,
      entry.f,
      now,
      now,
    ],
  );
}

export async function updateDiaryEntry(
  id: string,
  grams: number,
  meal: MealIndex,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE diary_entries SET grams = ?, meal = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
    [grams, meal, Date.now(), id],
  );
}

export async function softDeleteDiaryEntry(id: string): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  await db.runAsync(
    'UPDATE diary_entries SET deleted_at = ?, updated_at = ? WHERE id = ?',
    [now, now, id],
  );
}

export async function copyPreviousDayEntries(targetDate: string): Promise<number> {
  const prevDate = addDays(targetDate, -1);
  const [prevDay, currentDay] = await Promise.all([
    getDiaryDay(prevDate),
    getDiaryDay(targetDate),
  ]);
  if (prevDay.entries.length === 0) return 0;
  if (currentDay.entries.length + prevDay.entries.length > 100) {
    throw new Error('Supera el límite de 100 alimentos por día.');
  }

  const db = await getDatabase();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    for (const entry of prevDay.entries) {
      await db.runAsync(
        `INSERT INTO diary_entries
          (id, date, meal, food_id, name, emoji, image_url, grams, k, p, c, f, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          generateId('ent'),
          targetDate,
          entry.meal,
          entry.foodId,
          entry.name,
          entry.emoji,
          entry.imageUrl ?? null,
          entry.grams,
          entry.k,
          entry.p,
          entry.c,
          entry.f,
          now,
          now,
        ],
      );
    }
  });
  return prevDay.entries.length;
}

export async function getAllFoods(): Promise<Food[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<FoodRow>('SELECT * FROM foods ORDER BY name ASC');
  return rows.map((row) => mapFoodRow(row));
}

export async function getFoodWithPortions(foodId: string): Promise<Food | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<FoodRow>('SELECT * FROM foods WHERE id = ?', [foodId]);
  if (!row) return null;

  const portionRows = await db.getAllAsync<{
    label: string;
    grams: number;
    url: string | null;
    is_custom: number;
  }>(
    'SELECT label, grams, url, is_custom FROM food_portions WHERE food_id = ? ORDER BY is_custom DESC, grams ASC',
    [foodId],
  );

  const portions: FoodPortion[] = portionRows.map((p) => ({
    label: p.label,
    grams: p.grams,
    url: p.url ?? undefined,
    isCustom: p.is_custom === 1,
  }));

  return mapFoodRow(row, portions);
}

export async function getFoodByBarcode(barcode: string): Promise<Food | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<FoodRow>('SELECT * FROM foods WHERE barcode = ?', [
    barcode.trim(),
  ]);
  if (!row) return null;
  return getFoodWithPortions(row.id);
}

export async function upsertFood(food: Food): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO foods
        (id, name, emoji, k, p, c, f, category, preparation, aliases_json, source_json, barcode, image_url, unit, is_custom, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
         barcode = excluded.barcode,
         image_url = excluded.image_url,
         unit = excluded.unit,
         is_custom = excluded.is_custom,
         updated_at = excluded.updated_at`,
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
        food.imageUrl ?? null,
        food.unit ?? 'g',
        food.isCustom ? 1 : 0,
        now,
      ],
    );

    if (food.portions?.length) {
      for (let i = 0; i < food.portions.length; i++) {
        const p = food.portions[i];
        await db.runAsync(
          `INSERT INTO food_portions (id, food_id, label, grams, url, is_custom)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET label = excluded.label, grams = excluded.grams`,
          [
            `${food.id}-p-${i}`,
            food.id,
            p.label,
            p.grams,
            p.url ?? null,
            p.isCustom ? 1 : 0,
          ],
        );
      }
    }
  });
}

export async function saveCustomPortion(
  foodId: string,
  label: string,
  grams: number,
): Promise<void> {
  const db = await getDatabase();
  const cleanLabel = label.trim().slice(0, 40);
  await db.runAsync(
    `INSERT INTO food_portions (id, food_id, label, grams, url, is_custom)
     VALUES (?, ?, ?, ?, NULL, 1)`,
    [generateId('port'), foodId, cleanLabel, grams],
  );
}

export async function deleteCustomFood(foodId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM foods WHERE id = ? AND is_custom = 1', [foodId]);
}

export async function getFoodUsageCounts(): Promise<Map<string, number>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ food_id: string; total: number }>(
    `SELECT food_id, COUNT(*) as total
     FROM diary_entries
     WHERE deleted_at IS NULL
     GROUP BY food_id`,
  );
  return new Map(rows.map((r) => [r.food_id, r.total]));
}

export async function getFoodUsageCountsByMeal(meal: MealIndex): Promise<Map<string, number>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ food_id: string; total: number }>(
    `SELECT food_id, COUNT(*) as total
     FROM diary_entries
     WHERE deleted_at IS NULL AND meal = ?
     GROUP BY food_id`,
    [meal],
  );
  return new Map(rows.map((r) => [r.food_id, r.total]));
}

export async function getWeightLogs(): Promise<WeightLog[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ date: string; value: number; updated_at: number }>(
    `SELECT date, value, updated_at
     FROM weight_logs
     WHERE deleted_at IS NULL
     ORDER BY date DESC`,
  );
  return rows.map((r) => ({ date: r.date, value: r.value, updatedAt: r.updated_at }));
}

export async function saveWeightLog(date: string, value: number): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO weight_logs (date, value, updated_at, deleted_at)
       VALUES (?, ?, ?, NULL)
       ON CONFLICT(date) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at,
         deleted_at = NULL`,
      [date, value, now],
    );
    // Keep user_profile.weight_kg aligned when logging today's or latest weight
    if (date >= localDateString()) {
      await db.runAsync('UPDATE user_profile SET weight_kg = ?, updated_at = ? WHERE id = 1', [
        value,
        now,
      ]);
    }
  });
}

export async function deleteWeightLog(date: string): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  await db.runAsync(
    'UPDATE weight_logs SET deleted_at = ?, updated_at = ? WHERE date = ?',
    [now, now, date],
  );
}

export interface DailyHistoryPoint {
  date: string;
  kcal: number;
  p: number;
  c: number;
  f: number;
  waterGlasses: number;
  goalKcal: number;
}

export interface ProgressStats {
  totalActiveDays: number;
  currentStreak: number;
  avgKcal7d: number;
}

export async function getDailyCalorieHistory(
  days = 7,
  endDate: string = localDateString(),
): Promise<DailyHistoryPoint[]> {
  const db = await getDatabase();
  const dates = recentDates(days, endDate);
  const startDate = dates[0];

  const [entrySums, waterRows, goal] = await Promise.all([
    db.getAllAsync<{ date: string; k: number; p: number; c: number; f: number }>(
      `SELECT
         date,
         SUM(k * grams / 100.0) as k,
         SUM(p * grams / 100.0) as p,
         SUM(c * grams / 100.0) as c,
         SUM(f * grams / 100.0) as f
       FROM diary_entries
       WHERE deleted_at IS NULL AND date BETWEEN ? AND ?
       GROUP BY date`,
      [startDate, endDate],
    ),
    db.getAllAsync<{ date: string; ml: number }>(
      'SELECT date, ml FROM water_logs WHERE date BETWEEN ? AND ?',
      [startDate, endDate],
    ),
    getEffectiveGoal(endDate),
  ]);

  const entryMap = new Map(entrySums.map((r) => [r.date, r]));
  const waterMap = new Map(waterRows.map((r) => [r.date, r.ml]));

  return dates.map((d) => {
    const e = entryMap.get(d);
    const ml = waterMap.get(d) ?? 0;
    return {
      date: d,
      kcal: Math.round(e?.k ?? 0),
      p: Math.round(e?.p ?? 0),
      c: Math.round(e?.c ?? 0),
      f: Math.round(e?.f ?? 0),
      waterGlasses: Math.round(ml / 250),
      goalKcal: Math.round(goal.k),
    };
  });
}

export async function getProgressStats(today: string = localDateString()): Promise<ProgressStats> {
  const db = await getDatabase();
  const dateRows = await db.getAllAsync<{ date: string }>(
    `SELECT DISTINCT date
     FROM diary_entries
     WHERE deleted_at IS NULL
     ORDER BY date DESC`,
  );
  const activeDates = new Set(dateRows.map((r) => r.date));
  const totalActiveDays = activeDates.size;

  // Count consecutive days ending today (or yesterday if nothing logged yet today)
  let currentStreak = 0;
  let cursor = activeDates.has(today) ? today : addDays(today, -1);
  while (activeDates.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  const history = await getDailyCalorieHistory(7, today);
  const loggedDays = history.filter((h) => h.kcal > 0);
  const avgKcal7d =
    loggedDays.length > 0
      ? Math.round(loggedDays.reduce((sum, h) => sum + h.kcal, 0) / loggedDays.length)
      : 0;

  return { totalActiveDays, currentStreak, avgKcal7d };
}

export const DEFAULT_USER_PROFILE: UserProfile = {
  name: 'Stefano',
  sex: 'male',
  ageYears: 25,
  heightCm: 175,
  weightKg: 75,
  targetWeightKg: 70,
  activity: 'moderate',
  goal: 'lose',
  pace: 'moderate',
  dietStyle: 'balanced',
  manualOverride: false,
};

export async function getUserProfile(): Promise<UserProfile> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    name: string;
    sex: BiologicalSex;
    age_years: number;
    height_cm: number;
    weight_kg: number;
    target_weight_kg: number;
    activity: ActivityLevel;
    goal: GoalMode;
    pace: GoalPace;
    diet_style: DietStyle;
    manual_override: number;
  }>('SELECT * FROM user_profile WHERE id = 1');

  if (!row) return { ...DEFAULT_USER_PROFILE };

  return {
    name: row.name,
    sex: row.sex,
    ageYears: row.age_years,
    heightCm: row.height_cm,
    weightKg: row.weight_kg,
    targetWeightKg: row.target_weight_kg,
    activity: row.activity,
    goal: row.goal,
    pace: row.pace,
    dietStyle: row.diet_style,
    manualOverride: row.manual_override === 1,
  };
}

export async function saveUserProfileAndGoals(
  profile: UserProfile,
  goal: DailyGoal,
  syncWeightLog = true,
): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO user_profile
        (id, name, sex, age_years, height_cm, weight_kg, target_weight_kg, activity, goal, pace, diet_style, manual_override, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         sex = excluded.sex,
         age_years = excluded.age_years,
         height_cm = excluded.height_cm,
         weight_kg = excluded.weight_kg,
         target_weight_kg = excluded.target_weight_kg,
         activity = excluded.activity,
         goal = excluded.goal,
         pace = excluded.pace,
         diet_style = excluded.diet_style,
         manual_override = excluded.manual_override,
         updated_at = excluded.updated_at`,
      [
        profile.name,
        profile.sex,
        profile.ageYears,
        profile.heightCm,
        profile.weightKg,
        profile.targetWeightKg,
        profile.activity,
        profile.goal,
        profile.pace,
        profile.dietStyle,
        profile.manualOverride ? 1 : 0,
        now,
      ],
    );

    await db.runAsync(
      `INSERT INTO goal_history (effective_date, name, k, p, c, f, water, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(effective_date) DO UPDATE SET
         name = excluded.name,
         k = excluded.k,
         p = excluded.p,
         c = excluded.c,
         f = excluded.f,
         water = excluded.water,
         updated_at = excluded.updated_at`,
      [goal.effectiveDate, goal.name, goal.k, goal.p, goal.c, goal.f, goal.water, now],
    );

    if (syncWeightLog && Number.isFinite(profile.weightKg) && profile.weightKg >= 20) {
      await db.runAsync(
        `INSERT INTO weight_logs (date, value, updated_at, deleted_at)
         VALUES (?, ?, ?, NULL)
         ON CONFLICT(date) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at,
           deleted_at = NULL`,
        [goal.effectiveDate, profile.weightKg, now],
      );
    }
  });
}

export interface CustomRecipeItem {
  foodId: string;
  name: string;
  emoji: string;
  portionLabel: string;
  grams: number;
  k: number;
  p: number;
  c: number;
  f: number;
}

export interface CustomRecipe {
  id: string;
  name: string;
  emoji: string;
  imageUrl?: string;
  meal: MealIndex;
  totalGrams: number;
  items: CustomRecipeItem[];
  updatedAt: number;
}

export async function getCustomRecipes(): Promise<CustomRecipe[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    emoji: string;
    image_url: string | null;
    meal: MealIndex;
    total_grams: number;
    items_json: string;
    updated_at: number;
  }>('SELECT * FROM custom_recipes ORDER BY updated_at DESC');

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    emoji: r.emoji,
    imageUrl: r.image_url ?? undefined,
    meal: r.meal,
    totalGrams: r.total_grams,
    items: JSON.parse(r.items_json) as CustomRecipeItem[],
    updatedAt: r.updated_at,
  }));
}

export async function saveCustomRecipe(
  recipe: Omit<CustomRecipe, 'updatedAt'>,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO custom_recipes (id, name, emoji, image_url, meal, total_grams, items_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       emoji = excluded.emoji,
       image_url = excluded.image_url,
       meal = excluded.meal,
       total_grams = excluded.total_grams,
       items_json = excluded.items_json,
       updated_at = excluded.updated_at`,
    [
      recipe.id,
      recipe.name,
      recipe.emoji,
      recipe.imageUrl ?? null,
      recipe.meal,
      recipe.totalGrams,
      JSON.stringify(recipe.items),
      Date.now(),
    ],
  );
}

export async function deleteCustomRecipe(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM custom_recipes WHERE id = ?', [id]);
}

export async function logRecipeToDiary(
  date: string,
  meal: MealIndex,
  recipe: {
    id: string;
    name: string;
    emoji: string;
    imageUrl?: string;
    totalGrams: number;
    totals: MacroTotals;
  },
  fraction = 1,
): Promise<void> {
  const grams = Math.max(1, Math.round(recipe.totalGrams * fraction * 10) / 10);
  const scale = 100 / Math.max(1, recipe.totalGrams);
  await addDiaryEntry({
    id: generateId('ent'),
    date,
    meal,
    foodId: `recipe-${recipe.id}`,
    name: recipe.name,
    emoji: recipe.emoji,
    imageUrl: recipe.imageUrl,
    grams,
    k: Math.round(recipe.totals.k * scale * 100) / 100,
    p: Math.round(recipe.totals.p * scale * 100) / 100,
    c: Math.round(recipe.totals.c * scale * 100) / 100,
    f: Math.round(recipe.totals.f * scale * 100) / 100,
  });
}

export interface PlanItem {
  id: string;
  date: string;
  meal: MealIndex;
  itemType: 'recipe' | 'food';
  refId: string;
  grams: number | null;
}

export type WeekPlanItemsMap = Record<string, Record<MealIndex, PlanItem[]>>;

export async function getPlanItemsForWeek(dates: string[]): Promise<WeekPlanItemsMap> {
  if (dates.length === 0) return {};
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    date: string;
    meal: MealIndex;
    item_type: 'recipe' | 'food';
    ref_id: string;
    grams: number | null;
  }>(
    `SELECT id, date, meal, item_type, ref_id, grams
     FROM meal_plan_items
     WHERE date BETWEEN ? AND ?
     ORDER BY updated_at ASC`,
    [dates[0], dates[dates.length - 1]],
  );

  const map: WeekPlanItemsMap = {};
  for (const r of rows) {
    if (!map[r.date]) map[r.date] = { 0: [], 1: [], 2: [], 3: [] };
    map[r.date][r.meal].push({
      id: r.id,
      date: r.date,
      meal: r.meal,
      itemType: r.item_type,
      refId: r.ref_id,
      grams: r.grams,
    });
  }
  return map;
}

export async function addPlanItem(
  date: string,
  meal: MealIndex,
  itemType: 'recipe' | 'food',
  refId: string,
  grams: number | null = null,
): Promise<PlanItem> {
  const db = await getDatabase();
  const id = generateId('pli');
  await db.runAsync(
    `INSERT INTO meal_plan_items (id, date, meal, item_type, ref_id, grams, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, date, meal, itemType, refId, grams, Date.now()],
  );
  return { id, date, meal, itemType, refId, grams };
}

export async function removePlanItem(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM meal_plan_items WHERE id = ?', [id]);
}

export async function generateWeekPlan(
  dates: string[],
  recipesByMeal: Record<MealIndex, string[]>,
): Promise<void> {
  if (dates.length === 0) return;
  const db = await getDatabase();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM meal_plan_items WHERE date BETWEEN ? AND ?', [
      dates[0],
      dates[dates.length - 1],
    ]);
    for (let dayIdx = 0; dayIdx < dates.length; dayIdx++) {
      const d = dates[dayIdx];
      for (const meal of [0, 1, 2, 3] as MealIndex[]) {
        const pool = recipesByMeal[meal];
        if (!pool || pool.length === 0) continue;
        const chosenId = pool[dayIdx % pool.length];
        await db.runAsync(
          `INSERT INTO meal_plan_items (id, date, meal, item_type, ref_id, grams, updated_at)
           VALUES (?, ?, ?, 'recipe', ?, NULL, ?)`,
          [generateId('pli'), d, meal, chosenId, now + dayIdx * 10 + meal],
        );
      }
    }
  });
}

export async function getShoppingChecks(): Promise<Set<string>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ food_id: string }>(
    'SELECT food_id FROM shopping_checks WHERE checked = 1',
  );
  return new Set(rows.map((r) => r.food_id));
}

export async function toggleShoppingCheck(foodId: string, checked: boolean): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO shopping_checks (food_id, checked, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(food_id) DO UPDATE SET
       checked = excluded.checked,
       updated_at = excluded.updated_at`,
    [foodId, checked ? 1 : 0, Date.now()],
  );
}

export async function clearShoppingChecks(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM shopping_checks');
}
