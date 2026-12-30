import type {
  ActivityLevel,
  BmiResult,
  DietStyle,
  Food,
  GoalMode,
  GoalPace,
  MacroTotals,
  Recipe,
  TdeeInput,
  TdeeResult,
} from './types.ts';

export interface MacroEntryLike {
  k: number;
  p: number;
  c: number;
  f: number;
  grams: number;
}

export function calculateMacros(entries: readonly MacroEntryLike[]): MacroTotals {
  return entries.reduce<MacroTotals>(
    (acc, entry) => {
      const ratio = entry.grams / 100;
      acc.k += entry.k * ratio;
      acc.p += entry.p * ratio;
      acc.c += entry.c * ratio;
      acc.f += entry.f * ratio;
      return acc;
    },
    { k: 0, p: 0, c: 0, f: 0 },
  );
}

export function calculateFoodPortion(food: Pick<Food, 'k' | 'p' | 'c' | 'f'>, grams: number): MacroTotals {
  return calculateMacros([{ ...food, grams }]);
}

export function convertToGrams(amount: number, gramsPerUnit: number): number {
  const grams = amount * gramsPerUnit;
  if (!Number.isFinite(grams) || grams < 0.001 || grams > 10000) {
    return Number.NaN;
  }
  return Math.round(grams * 1000) / 1000;
}

export function calculateRecipeNutrition(
  recipe: Recipe,
  foodById: ReadonlyMap<string, Food>,
): MacroTotals {
  const entries: MacroEntryLike[] = [];
  for (const [foodId, grams] of recipe.items) {
    const food = foodById.get(foodId);
    if (!food) {
      throw new Error(`Ingrediente desconocido en receta "${recipe.id}": ${foodId}`);
    }
    entries.push({ k: food.k, p: food.p, c: food.c, f: food.f, grams });
  }
  return calculateMacros(entries);
}

export function recipePer100g(
  recipe: Recipe,
  foodById: ReadonlyMap<string, Food>,
): MacroTotals {
  const total = calculateRecipeNutrition(recipe, foodById);
  const scale = 100 / recipe.yieldGrams;
  return {
    k: Math.round(total.k * scale * 100) / 100,
    p: Math.round(total.p * scale * 100) / 100,
    c: Math.round(total.c * scale * 100) / 100,
    f: Math.round(total.f * scale * 100) / 100,
  };
}

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

// Weekly weight change rate (kg/week) by pace (7700 kcal ≈ 1 kg)
const PACE_WEEKLY_KG: Record<GoalMode, Record<GoalPace, number>> = {
  lose: { mild: 0.25, moderate: 0.5, aggressive: 0.75 },
  maintain: { mild: 0, moderate: 0, aggressive: 0 },
  gain: { mild: 0.15, moderate: 0.25, aggressive: 0.4 },
};

export function calculateBMI(weightKg: number, heightCm: number): BmiResult {
  const heightM = Math.max(0.5, heightCm / 100);
  const raw = weightKg / (heightM * heightM);
  const value = Math.round(raw * 10) / 10;
  const category: BmiResult['category'] =
    value < 18.5
      ? 'Bajo peso'
      : value < 25
        ? 'Saludable'
        : value < 30
          ? 'Sobrepeso'
          : 'Obesidad';
  return { value, category };
}

/** Fitia-inspired Mifflin-St Jeor TDEE, pace, diet style & hydration engine. */
export function calculateTDEE(input: TdeeInput): TdeeResult {
  const pace: GoalPace = input.pace ?? 'moderate';
  const dietStyle: DietStyle = input.dietStyle ?? 'balanced';

  const baseBmr =
    10 * input.weightKg +
    6.25 * input.heightCm -
    5 * input.ageYears +
    (input.sex === 'male' ? 5 : -161);
  const bmr = Math.max(1000, Math.round(baseBmr));
  const tdee = Math.round(bmr * ACTIVITY_MULTIPLIERS[input.activity]);

  const weeklyKgRate = PACE_WEEKLY_KG[input.goal][pace];
  const rawDelta = Math.round((weeklyKgRate * 7700) / 7);
  const signedDelta =
    input.goal === 'lose' ? -rawDelta : input.goal === 'gain' ? rawDelta : 0;

  // Safe minimum calorie floors (1200 kcal women / 1500 kcal men)
  const minKcal = input.sex === 'male' ? 1500 : 1200;
  const targetKcal = Math.max(minKcal, Math.round(tdee + signedDelta));
  const dailyDeltaKcal = targetKcal - tdee;

  // Protein g/kg based on goal + diet style
  let proteinPerKg = input.goal === 'maintain' ? 1.6 : 1.8;
  if (dietStyle === 'high_protein') proteinPerKg = 2.2;
  else if (dietStyle === 'low_carb') proteinPerKg = 2.0;

  const proteinGrams = Math.min(
    Math.round((targetKcal * 0.45) / 4),
    Math.max(50, Math.round(input.weightKg * proteinPerKg)),
  );

  const remainingAfterProtein = Math.max(300, targetKcal - proteinGrams * 4);

  // Fat share of remaining calories by diet style
  let fatKcalShare = 0.32;
  if (dietStyle === 'low_carb') fatKcalShare = 0.58;
  else if (dietStyle === 'low_fat') fatKcalShare = 0.22;
  else if (dietStyle === 'high_protein') fatKcalShare = 0.3;

  const fatGrams = Math.max(35, Math.round((remainingAfterProtein * fatKcalShare) / 9));
  const carbKcal = Math.max(120, targetKcal - proteinGrams * 4 - fatGrams * 9);
  const carbsGrams = Math.round(carbKcal / 4);

  // Hydration: ~35 ml/kg + activity boost, rounded to 250 ml glasses
  const activityWaterBonus =
    input.activity === 'very_active'
      ? 500
      : input.activity === 'active' || input.activity === 'moderate'
        ? 250
        : 0;
  const rawWaterMl = Math.min(5000, Math.max(1750, input.weightKg * 35 + activityWaterBonus));
  const waterGlasses = Math.round(rawWaterMl / 250);
  const waterMl = waterGlasses * 250;

  // Estimated timeline to targetWeightKg
  let estimatedWeeks: number | null = null;
  if (
    input.targetWeightKg !== undefined &&
    Number.isFinite(input.targetWeightKg) &&
    weeklyKgRate > 0
  ) {
    const kgDiff =
      input.goal === 'lose'
        ? input.weightKg - input.targetWeightKg
        : input.goal === 'gain'
          ? input.targetWeightKg - input.weightKg
          : 0;
    if (kgDiff > 0.2) {
      estimatedWeeks = Math.max(1, Math.ceil(kgDiff / weeklyKgRate));
    }
  }

  return {
    bmr,
    tdee,
    dailyDeltaKcal,
    weeklyKgRate,
    estimatedWeeks,
    bmi: calculateBMI(input.weightKg, input.heightCm),
    targetKcal,
    proteinGrams,
    carbsGrams,
    fatGrams,
    waterMl,
    waterGlasses,
  };
}

export interface CoherenceResult {
  coherent: boolean;
  expectedKcal: number;
  reportedKcal: number;
  diffKcal: number;
}

/** Checks if reported kcal/100g matches Atwater macros (4P + 4C + 9F) within label tolerances. */
export function checkNutritionCoherence(
  food: Pick<Food, 'k' | 'p' | 'c' | 'f'>,
): CoherenceResult {
  const expectedKcal = Math.round(4 * food.p + 4 * food.c + 9 * food.f);
  const reportedKcal = Math.round(food.k);
  const diffKcal = Math.abs(expectedKcal - reportedKcal);
  // Allow generous tolerance for dietary fiber (counted in total carbs), rounding, or water
  const tolerance = Math.max(35, Math.round(Math.max(expectedKcal, reportedKcal) * 0.25));
  return {
    coherent: diffKcal <= tolerance,
    expectedKcal,
    reportedKcal,
    diffKcal,
  };
}

const LIQUID_NAME_RE =
  /\b(leche|jugo|zumo|chicha|bebida|nectar|gaseosa|refresco|cafe|te |infusion|agua|yogur bebible|aceite|vinagre|sillao|caldo)\b/i;
const DRY_POWDER_RE = /\b(polvo|cocoa|cacao|harina|avena|granulado|seco|instantaneo)\b/i;

export function isLiquidFood(food: Pick<Food, 'name' | 'category' | 'unit' | 'preparation'>): boolean {
  if (food.unit === 'ml') return true;
  const text = `${food.name} ${food.preparation ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (DRY_POWDER_RE.test(text)) return false;
  if (food.category === 'Bebidas') return true;
  return LIQUID_NAME_RE.test(text);
}
