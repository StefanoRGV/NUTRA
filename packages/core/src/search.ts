import type { Food, MealIndex } from './types.ts';

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface SearchFoodsOptions {
  category?: string;
  limit?: number;
  meal?: MealIndex;
  usageCounts?: ReadonlyMap<string, number>;
  mealUsageCounts?: ReadonlyMap<string, number>;
}

const BREAKFAST_KEYWORDS = [
  'huevo',
  'avena',
  'pan',
  'tostada',
  'yogur',
  'leche',
  'queso',
  'palta',
  'platano',
  'manzana',
  'fresa',
  'arandano',
  'papaya',
  'granola',
  'cafe',
  'te ',
  'mantequilla',
  'mermelada',
  'miel',
  'chia',
];

const LUNCH_KEYWORDS = [
  'pollo',
  'pechuga',
  'carne',
  'res',
  'cerdo',
  'pavo',
  'pavita',
  'pescado',
  'salmon',
  'atun',
  'bonito',
  'jurel',
  'trucha',
  'arroz',
  'quinua',
  'fideo',
  'pasta',
  'lenteja',
  'frejol',
  'frijol',
  'garbanzo',
  'pallar',
  'papa',
  'camote',
  'yuca',
  'ensalada',
  'brocoli',
  'tomate',
  'lechuga',
  'espinaca',
];

const DINNER_KEYWORDS = [
  'pollo',
  'pechuga',
  'pescado',
  'salmon',
  'atun',
  'huevo',
  'pavo',
  'pavita',
  'queso fresco',
  'brocoli',
  'espinaca',
  'tomate',
  'lechuga',
  'zapallo',
  'palta',
  'papa',
  'camote',
  'quinua',
  'arroz',
  'pan',
  'yogur',
];

const SNACK_KEYWORDS = [
  'manzana',
  'platano',
  'fresa',
  'arandano',
  'mandarina',
  'naranja',
  'uva',
  'pera',
  'almendra',
  'nuez',
  'mani',
  'pecana',
  'chia',
  'yogur',
  'queso',
  'galleta',
  'barra',
  'chocolate',
  'canchita',
  'popcorn',
];

const CATEGORY_MEAL_SCORE: Record<MealIndex, Record<string, number>> = {
  // 0: Desayuno
  0: {
    Lácteos: 28,
    Frutas: 26,
    Bebidas: 24,
    'Cereales y panes': 22,
    'Frutos secos y semillas': 18,
    'Carnes y huevos': 6,
    Envasados: 10,
  },
  // 1: Almuerzo
  1: {
    'Carnes y huevos': 28,
    Pescados: 28,
    Legumbres: 28,
    Tubérculos: 26,
    Verduras: 24,
    'Cereales y panes': 20,
    'Aceites y condimentos': 12,
  },
  // 2: Cena
  2: {
    Pescados: 28,
    Verduras: 26,
    'Carnes y huevos': 24,
    Tubérculos: 20,
    'Cereales y panes': 18,
    Lácteos: 16,
    Legumbres: 14,
  },
  // 3: Snacks
  3: {
    Frutas: 30,
    'Frutos secos y semillas': 30,
    Envasados: 26,
    Lácteos: 24,
    Bebidas: 20,
    'Cereales y panes': 12,
  },
};

export function getMealAffinityScore(food: Food, meal: MealIndex): number {
  const categoryScore = CATEGORY_MEAL_SCORE[meal][food.category || ''] ?? 0;
  const text = normalizeSearchText([food.name, ...(food.aliases ?? [])].join(' '));

  const keywords =
    meal === 0
      ? BREAKFAST_KEYWORDS
      : meal === 1
        ? LUNCH_KEYWORDS
        : meal === 2
          ? DINNER_KEYWORDS
          : SNACK_KEYWORDS;

  const keywordBonus = keywords.some((kw) => text.includes(kw)) ? 25 : 0;

  // Penalize raw meat/fish/legumes at breakfast or snacks unless explicitly matched
  if ((meal === 0 || meal === 3) && (food.category === 'Pescados' || food.category === 'Legumbres')) {
    return 0;
  }
  if (meal === 0 && food.category === 'Carnes y huevos' && !text.includes('huevo')) {
    return 2;
  }

  return categoryScore + keywordBonus;
}

export function searchFoods(
  foods: readonly Food[],
  query: string,
  options: SearchFoodsOptions = {},
): Food[] {
  const { category, limit = 50, meal, usageCounts, mealUsageCounts } = options;
  const normalizedQuery = normalizeSearchText(query);
  const words = normalizedQuery.split(/\s+/).filter(Boolean);

  const scored: Array<{ food: Food; score: number }> = [];

  for (const food of foods) {
    const foodCategory = food.category || 'Mis alimentos';
    if (category && foodCategory !== category) continue;

    const normalizedName = normalizeSearchText(food.name);
    const haystack = normalizeSearchText([food.name, ...(food.aliases ?? [])].join(' '));
    if (words.length > 0 && !words.every((w) => haystack.includes(w))) continue;

    let score = 0;
    const mealFreq = mealUsageCounts?.get(food.id) ?? 0;
    const totalFreq = usageCounts?.get(food.id) ?? 0;
    const affinity = meal !== undefined ? getMealAffinityScore(food, meal) : 0;

    if (normalizedQuery) {
      // Text relevance dominates when the user is actively typing
      if (normalizedName === normalizedQuery) score += 200;
      else if (normalizedName.startsWith(normalizedQuery)) score += 120;
      else if (normalizedName.includes(normalizedQuery)) score += 60;
      score += mealFreq * 12 + totalFreq * 4 + affinity * 0.4;
    } else {
      // Initial browse: prioritize what the user eats at this meal, then meal-appropriate foods
      score += mealFreq * 35 + totalFreq * 6 + affinity;
    }

    scored.push({ food, score });
  }

  scored.sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name, 'es'));
  return scored.slice(0, limit).map((item) => item.food);
}
