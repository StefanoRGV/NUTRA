import type { CatalogData, Food, Recipe } from './types.ts';

function isValidFood(food: unknown): food is Food {
  if (!food || typeof food !== 'object') return false;
  const f = food as Record<string, unknown>;
  return (
    typeof f.id === 'string' &&
    f.id.length > 0 &&
    typeof f.name === 'string' &&
    f.name.length > 0 &&
    typeof f.emoji === 'string' &&
    ['k', 'p', 'c', 'f'].every((key) => {
      const val = f[key];
      return typeof val === 'number' && Number.isFinite(val) && val >= 0;
    })
  );
}

export function validateCatalog(data: unknown): CatalogData {
  if (!data || typeof data !== 'object') {
    throw new Error('El catálogo no tiene un formato válido.');
  }
  const raw = data as Record<string, unknown>;
  if (!Array.isArray(raw.base) || raw.base.length === 0 || !raw.base.every(isValidFood)) {
    throw new Error('La lista base de alimentos es inválida.');
  }
  if (!Array.isArray(raw.recipes) || raw.recipes.length === 0) {
    throw new Error('La lista de recetas es inválida.');
  }

  const foodIds = new Set(raw.base.map((food) => food.id));
  if (foodIds.size !== raw.base.length) {
    throw new Error('Existen IDs de alimentos duplicados en el catálogo.');
  }

  const recipes = raw.recipes as Recipe[];
  const recipeIds = new Set<string>();
  for (const recipe of recipes) {
    if (
      !recipe ||
      typeof recipe.id !== 'string' ||
      typeof recipe.name !== 'string' ||
      !Number.isInteger(recipe.meal) ||
      recipe.meal < 0 ||
      recipe.meal > 3 ||
      !Number.isFinite(recipe.yieldGrams) ||
      recipe.yieldGrams <= 0 ||
      !Array.isArray(recipe.items) ||
      recipe.items.length === 0 ||
      !recipe.items.every(
        (item) =>
          Array.isArray(item) &&
          foodIds.has(item[0]) &&
          typeof item[1] === 'number' &&
          Number.isFinite(item[1]) &&
          item[1] > 0,
      )
    ) {
      throw new Error(`Receta inválida en catálogo: ${String(recipe?.id)}`);
    }
    recipeIds.add(recipe.id);
  }
  if (recipeIds.size !== recipes.length) {
    throw new Error('Existen IDs de recetas duplicados en el catálogo.');
  }

  if (
    !Array.isArray(raw.legacyRecipeIds) ||
    !raw.legacyRecipeIds.every((id) => typeof id === 'string' && recipeIds.has(id))
  ) {
    throw new Error('Los IDs heredados de recetas son inválidos.');
  }

  return {
    base: raw.base,
    recipes,
    legacyRecipeIds: raw.legacyRecipeIds,
  };
}

export function isVerifiedFood(food: Pick<Food, 'source' | 'isCustom'>): boolean {
  if (food.isCustom || !food.source || food.source.estimated) return false;
  const name = food.source.name.toUpperCase();
  return name.includes('INS') || name.includes('USDA');
}

export function getFoodSourceTag(food: Pick<Food, 'source' | 'isCustom'>): string | null {
  if (food.isCustom) return 'Personal';
  if (!food.source) return null;
  const name = food.source.name.toUpperCase();
  if (name.includes('INS')) return '✓ INS';
  if (name.includes('USDA')) return '✓ USDA';
  if (name.includes('OPEN FOOD FACTS')) return 'OFF';
  return null;
}
