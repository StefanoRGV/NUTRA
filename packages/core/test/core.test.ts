import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  addDays,
  calculateBMI,
  calculateMacros,
  calculateRecipeNutrition,
  calculateTDEE,
  checkNutritionCoherence,
  convertToGrams,
  getFoodSourceTag,
  isLiquidFood,
  isValidBarcode,
  isValidDateString,
  isVerifiedFood,
  parseOpenFoodFactsResponse,
  recipePer100g,
  searchFoods,
  validateCatalog,
  weekDates,
} from '../src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalogPath = path.resolve(__dirname, '../../catalog/foods.json');
const rawCatalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

test('Catálogo base de Nutra es válido, verificado y calculable', () => {
  const catalog = validateCatalog(rawCatalog);
  assert.ok(catalog.base.length >= 100);
  assert.ok(catalog.recipes.length >= 20);
  assert.ok(catalog.base.every((f) => isVerifiedFood(f) && getFoodSourceTag(f)?.startsWith('✓')));

  const foodMap = new Map(catalog.base.map((f) => [f.id, f]));
  for (const recipe of catalog.recipes) {
    const total = calculateRecipeNutrition(recipe, foodMap);
    const per100 = recipePer100g(recipe, foodMap);
    assert.ok(total.k > 0);
    assert.ok(per100.k > 0);
  }
});

test('Cálculo de macros y conversión de porciones', () => {
  const macros = calculateMacros([
    { k: 165, p: 31, c: 0, f: 3.6, grams: 200 },
    { k: 130, p: 2.7, c: 28, f: 0.3, grams: 150 },
  ]);
  assert.equal(Math.round(macros.k), 525);
  assert.equal(Math.round(macros.p * 10) / 10, 66.1);

  assert.equal(convertToGrams(2, 50), 100);
  assert.equal(convertToGrams(500, 0.001), 0.5);
  assert.ok(Number.isNaN(convertToGrams(0, 100)));
  assert.ok(Number.isNaN(convertToGrams(200, 100)));
});

test('Búsqueda de alimentos sin acentos, por sinónimo y priorizando frecuentes', () => {
  const catalog = validateCatalog(rawCatalog);
  const bySynonym = searchFoods(catalog.base, 'sancochado');
  assert.ok(bySynonym.some((f) => f.id === 'f0'));

  const usage = new Map<string, number>([['f1', 15]]);
  const ranked = searchFoods(catalog.base, 'pollo', { usageCounts: usage });
  assert.equal(ranked[0]?.id, 'f1');

  const breakfastTop = searchFoods(catalog.base, '', { meal: 0, limit: 15 });
  assert.ok(breakfastTop.every((f) => f.category !== 'Pescados' && f.category !== 'Legumbres'));

  const lunchTop = searchFoods(catalog.base, '', { meal: 1, limit: 20 });
  assert.ok(lunchTop.some((f) => f.category === 'Carnes y huevos' || f.category === 'Pescados'));

  const snackTop = searchFoods(catalog.base, '', { meal: 3, limit: 15 });
  assert.ok(snackTop.every((f) => f.category !== 'Pescados' && f.category !== 'Legumbres'));
});

test('Fechas locales seguras y rango semanal', () => {
  assert.equal(isValidDateString('2026-02-28'), true);
  assert.equal(isValidDateString('2026-02-30'), false);
  assert.equal(addDays('2026-12-30', 2), '2027-01-01');
  assert.equal(weekDates('2026-12-30').length, 7);
});

test('Calculadora TDEE, IMC, ritmos y estilos de dieta devuelven objetivos coherentes', () => {
  const bmi = calculateBMI(75, 175);
  assert.equal(bmi.value, 24.5);
  assert.equal(bmi.category, 'Saludable');

  const mild = calculateTDEE({
    sex: 'male',
    ageYears: 25,
    weightKg: 75,
    heightCm: 175,
    activity: 'moderate',
    goal: 'lose',
    pace: 'mild',
    dietStyle: 'balanced',
    targetWeightKg: 70,
  });
  const moderate = calculateTDEE({
    sex: 'male',
    ageYears: 25,
    weightKg: 75,
    heightCm: 175,
    activity: 'moderate',
    goal: 'lose',
    pace: 'moderate',
    dietStyle: 'high_protein',
    targetWeightKg: 70,
  });
  const lowCarb = calculateTDEE({
    sex: 'male',
    ageYears: 25,
    weightKg: 75,
    heightCm: 175,
    activity: 'moderate',
    goal: 'lose',
    pace: 'moderate',
    dietStyle: 'low_carb',
  });

  assert.ok(moderate.targetKcal < mild.targetKcal);
  assert.ok(moderate.proteinGrams > mild.proteinGrams);
  assert.ok(lowCarb.carbsGrams < mild.carbsGrams);
  assert.equal(moderate.estimatedWeeks, 10);
  assert.ok(moderate.waterGlasses >= 10);
});

test('Open Food Facts valida códigos de barras y nutriments', () => {
  assert.equal(isValidBarcode('7750182001234'), true);
  assert.equal(isValidBarcode('123'), false);

  const parsed = parseOpenFoodFactsResponse('7750182001234', {
    status: 1,
    product: {
      product_name: 'Yogurt Griego Natural',
      image_front_small_url: 'https://images.openfoodfacts.org/images/products/test.jpg',
      nutriments: {
        'energy-kcal_100g': 95,
        proteins_100g: 9.2,
        carbohydrates_100g: 4.5,
        fat_100g: 4.0,
      },
    },
  });
  assert.ok(parsed);
  if (!parsed) throw new Error('Expected parsed product');
  assert.equal(parsed.id, 'off-7750182001234');
  assert.equal(parsed.k, 95);
  assert.equal(parsed.barcode, '7750182001234');
  assert.equal(parsed.imageUrl, 'https://images.openfoodfacts.org/images/products/test.jpg');

  // Fallback de kJ a kcal + extracción de porción del envase
  const fromKj = parseOpenFoodFactsResponse('7750182009999', {
    status: 1,
    product: {
      product_name_es: 'Leche Evaporada',
      brands: 'Gloria',
      serving_quantity: 120,
      serving_size: '1/2 taza',
      nutriments: {
        'energy-kj_100g': 544,
        proteins_100g: 6.5,
        carbohydrates_100g: 10,
        fat_100g: 7.5,
      },
    },
  });
  assert.ok(fromKj);
  if (!fromKj) throw new Error('Expected kJ fallback product');
  assert.equal(Math.round(fromKj.k), 130);
  assert.equal(fromKj.name, 'Leche Evaporada (Gloria)');
  assert.equal(fromKj.portions?.[0]?.grams, 120);

  // Caja de leche 1 L -> detectada como líquido (ml) con 1/2 taza, 1 taza, 1 vaso, 1/2 envase y envase completo
  const milkBox = parseOpenFoodFactsResponse('7751271001001', {
    status: 1,
    product: {
      product_name_es: 'Leche Entera UHT',
      brands: 'Gloria',
      quantity: '1 L',
      product_quantity: 1000,
      product_quantity_unit: 'ml',
      categories_tags: ['en:dairies', 'en:milks'],
      nutriments: {
        'energy-kcal_100g': 61,
        proteins_100g: 3.2,
        carbohydrates_100g: 4.8,
        fat_100g: 3.3,
      },
    },
  });
  assert.ok(milkBox);
  if (!milkBox) throw new Error('Expected milk box');
  assert.equal(milkBox.unit, 'ml');
  assert.equal(isLiquidFood(milkBox), true);
  assert.equal(checkNutritionCoherence(milkBox).coherent, true);
  const milkLabels = (milkBox.portions ?? []).map((p) => p.label);
  assert.ok(milkLabels.includes('1/2 taza'));
  assert.ok(milkLabels.includes('1 taza'));
  assert.ok(milkLabels.includes('1 vaso'));
  assert.ok(milkLabels.includes('1/2 envase'));
  assert.ok(milkLabels.includes('Envase completo'));

  // Paquete de galletas Rellenita 42 g -> sólido (g) con paquete completo y medio paquete
  const cookiePack = parseOpenFoodFactsResponse('7750106003339', {
    status: 1,
    product: {
      product_name_es: 'Rellenitas Chocolate',
      brands: 'GN',
      quantity: '42 g',
      product_quantity: 42,
      product_quantity_unit: 'g',
      categories_tags: ['en:snacks', 'en:biscuits-and-crackers'],
      nutriments: {
        'energy-kcal_100g': 495,
        proteins_100g: 6.5,
        carbohydrates_100g: 70,
        fat_100g: 21,
      },
    },
  });
  assert.ok(cookiePack);
  if (!cookiePack) throw new Error('Expected cookie pack');
  assert.equal(cookiePack.unit, 'g');
  assert.equal(checkNutritionCoherence(cookiePack).coherent, true);
  assert.ok((cookiePack.portions ?? []).some((p) => p.label === '1 paquete completo' && p.grams === 42));
  assert.ok((cookiePack.portions ?? []).some((p) => p.label === '1/2 paquete' && p.grams === 21));

  // Etiqueta incoherente detectada por Atwater
  const badLabel = checkNutritionCoherence({ k: 500, p: 2, c: 10, f: 1 });
  assert.equal(badLabel.coherent, false);

  const invalid = parseOpenFoodFactsResponse('7750182001234', {
    status: 1,
    product: { nutriments: { 'energy-kcal_100g': 9999 } },
  });
  assert.equal(invalid, null);
});
