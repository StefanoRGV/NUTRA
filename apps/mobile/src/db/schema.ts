export const SCHEMA_VERSION = 6;

export const MIGRATION_V1_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS foods (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🍽️',
  k REAL NOT NULL,
  p REAL NOT NULL,
  c REAL NOT NULL,
  f REAL NOT NULL,
  category TEXT,
  preparation TEXT,
  aliases_json TEXT,
  source_json TEXT,
  barcode TEXT,
  is_custom INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_foods_barcode ON foods(barcode);
CREATE INDEX IF NOT EXISTS idx_foods_category ON foods(category);

CREATE TABLE IF NOT EXISTS food_portions (
  id TEXT PRIMARY KEY NOT NULL,
  food_id TEXT NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  grams REAL NOT NULL,
  url TEXT,
  is_custom INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_food_portions_food ON food_portions(food_id);

CREATE TABLE IF NOT EXISTS diary_entries (
  id TEXT PRIMARY KEY NOT NULL,
  date TEXT NOT NULL,
  meal INTEGER NOT NULL CHECK (meal BETWEEN 0 AND 3),
  food_id TEXT NOT NULL,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL,
  grams REAL NOT NULL,
  k REAL NOT NULL,
  p REAL NOT NULL,
  c REAL NOT NULL,
  f REAL NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_diary_date ON diary_entries(date, deleted_at);
CREATE INDEX IF NOT EXISTS idx_diary_food ON diary_entries(food_id);

CREATE TABLE IF NOT EXISTS water_logs (
  date TEXT PRIMARY KEY NOT NULL,
  ml INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS weight_logs (
  date TEXT PRIMARY KEY NOT NULL,
  value REAL NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS goal_history (
  effective_date TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  k REAL NOT NULL,
  p REAL NOT NULL,
  c REAL NOT NULL,
  f REAL NOT NULL,
  water INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meal_plans (
  date TEXT NOT NULL,
  meal INTEGER NOT NULL CHECK (meal BETWEEN 0 AND 3),
  recipe_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (date, meal)
);

CREATE TABLE IF NOT EXISTS shopping_checks (
  food_id TEXT PRIMARY KEY NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
`;

export const MIGRATION_V2_SQL = `
CREATE TABLE IF NOT EXISTS user_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL,
  sex TEXT NOT NULL,
  age_years INTEGER NOT NULL,
  height_cm REAL NOT NULL,
  weight_kg REAL NOT NULL,
  target_weight_kg REAL NOT NULL,
  activity TEXT NOT NULL,
  goal TEXT NOT NULL,
  pace TEXT NOT NULL,
  diet_style TEXT NOT NULL,
  manual_override INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
`;

export const MIGRATION_V3_SQL = `
CREATE TABLE IF NOT EXISTS custom_recipes (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🍲',
  meal INTEGER NOT NULL CHECK (meal BETWEEN 0 AND 3),
  total_grams REAL NOT NULL,
  items_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

export const MIGRATION_V4_SQL = `
CREATE TABLE IF NOT EXISTS meal_plan_items (
  id TEXT PRIMARY KEY NOT NULL,
  date TEXT NOT NULL,
  meal INTEGER NOT NULL CHECK (meal BETWEEN 0 AND 3),
  item_type TEXT NOT NULL CHECK (item_type IN ('recipe', 'food')),
  ref_id TEXT NOT NULL,
  grams REAL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_plan_items_date ON meal_plan_items(date, meal);
`;
