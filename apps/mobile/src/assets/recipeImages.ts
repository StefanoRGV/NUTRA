import type { ImageSource } from 'expo-image';

const RECIPE_IMAGES: Record<string, ImageSource> = {
  'avena-platano': require('../../assets/recipes/avena-platano.jpg'),
  'tostadas-palta-huevo': require('../../assets/recipes/tostadas-palta-huevo.jpg'),
  'quinua-con-leche': require('../../assets/recipes/quinua-con-leche.jpg'),
  'bowl-pollo-quinua': require('../../assets/recipes/bowl-pollo-quinua.jpg'),
  'lomo-saltado': require('../../assets/recipes/lomo-saltado.jpg'),
  'arroz-con-pollo': require('../../assets/recipes/arroz-con-pollo.jpg'),
  'aji-de-gallina': require('../../assets/recipes/aji-de-gallina.jpg'),
  'tallarines-rojos': require('../../assets/recipes/tallarines-rojos.jpg'),
  'trucha-arroz-integral': require('../../assets/recipes/trucha-arroz-integral.jpg'),
  'atun-arroz-verduras': require('../../assets/recipes/atun-arroz-verduras.jpg'),
  'lentejas-camote': require('../../assets/recipes/lentejas-camote.jpg'),
  'crema-zapallo': require('../../assets/recipes/crema-zapallo.jpg'),
  'yogur-frutos-rojos': require('../../assets/recipes/yogur-frutos-rojos.jpg'),
};

export function getRecipeImage(recipeOrFoodId?: string | null): ImageSource | null {
  if (!recipeOrFoodId) return null;
  const key = recipeOrFoodId.startsWith('recipe-') ? recipeOrFoodId.slice(7) : recipeOrFoodId;
  return RECIPE_IMAGES[key] ?? null;
}
