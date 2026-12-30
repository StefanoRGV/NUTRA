export type MealIndex = 0 | 1 | 2 | 3;

export const MEAL_LABELS: readonly string[] = [
  'Desayuno',
  'Almuerzo',
  'Cena',
  'Snacks',
];

export interface FoodSource {
  name: string;
  code?: string;
  url?: string;
  estimated?: boolean;
}

export interface FoodPortion {
  label: string;
  grams: number;
  url?: string;
  isCustom?: boolean;
}

export type FoodUnit = 'g' | 'ml';

export interface Food {
  id: string;
  name: string;
  emoji: string;
  k: number; // kcal per 100 g (or 100 ml for liquids)
  p: number; // protein g per 100 g/ml
  c: number; // carbs g per 100 g/ml
  f: number; // fat g per 100 g/ml
  unit?: FoodUnit;
  category?: string;
  preparation?: string;
  aliases?: string[];
  source?: FoodSource;
  portions?: FoodPortion[];
  barcode?: string;
  imageUrl?: string;
  isCustom?: boolean;
}

export interface Recipe {
  id: string;
  name: string;
  emoji: string;
  meal: MealIndex;
  yieldGrams: number;
  steps: string;
  note?: string;
  items: Array<[foodId: string, grams: number]>;
}

export interface CatalogData {
  base: Food[];
  recipes: Recipe[];
  legacyRecipeIds: string[];
}

export interface MacroTotals {
  k: number;
  p: number;
  c: number;
  f: number;
}

export interface DiaryEntry {
  id: string;
  date: string; // YYYY-MM-DD local
  meal: MealIndex;
  foodId: string;
  name: string;
  emoji: string;
  imageUrl?: string;
  grams: number;
  // Snapshot per 100 g so editing a food later never alters past diary logs
  k: number;
  p: number;
  c: number;
  f: number;
  createdAt: number;
  updatedAt: number;
}

export interface DailyGoal {
  effectiveDate: string; // YYYY-MM-DD local
  name: string;
  k: number;
  p: number;
  c: number;
  f: number;
  water: number; // ml
}

export interface WeightLog {
  date: string; // YYYY-MM-DD local
  value: number; // kg
  updatedAt: number;
}

export type BiologicalSex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type GoalMode = 'lose' | 'maintain' | 'gain';
export type GoalPace = 'mild' | 'moderate' | 'aggressive';
export type DietStyle = 'balanced' | 'high_protein' | 'low_carb' | 'low_fat';

export interface UserProfile {
  name: string;
  sex: BiologicalSex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  activity: ActivityLevel;
  goal: GoalMode;
  pace: GoalPace;
  dietStyle: DietStyle;
  manualOverride: boolean;
}

export interface TdeeInput {
  sex: BiologicalSex;
  ageYears: number;
  weightKg: number;
  heightCm: number;
  activity: ActivityLevel;
  goal: GoalMode;
  pace?: GoalPace;
  dietStyle?: DietStyle;
  targetWeightKg?: number;
}

export interface BmiResult {
  value: number;
  category: 'Bajo peso' | 'Saludable' | 'Sobrepeso' | 'Obesidad';
}

export interface TdeeResult {
  bmr: number;
  tdee: number;
  dailyDeltaKcal: number;
  weeklyKgRate: number;
  estimatedWeeks: number | null;
  bmi: BmiResult;
  targetKcal: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  waterMl: number;
  waterGlasses: number;
}
