import type { Food, FoodPortion, FoodUnit } from './types.ts';

const BARCODE_RE = /^\d{8,14}$/;

export function isValidBarcode(code: string): boolean {
  return BARCODE_RE.test(code.trim());
}

export interface OpenFoodFactsPayload {
  status?: number;
  product?: {
    product_name?: string;
    product_name_es?: string;
    brands?: string;
    quantity?: string;
    product_quantity?: number | string;
    product_quantity_unit?: string;
    serving_size?: string;
    serving_quantity?: number | string;
    categories_tags?: string[];
    image_front_small_url?: string;
    image_front_thumb_url?: string;
    nutriments?: Record<string, unknown>;
  };
}

function detectLiquidProduct(
  name: string,
  unitRaw?: string,
  quantityText?: string,
  categories: string[] = [],
): boolean {
  const unitLower = (unitRaw || '').trim().toLowerCase();
  const qtyLower = (quantityText || '').trim().toLowerCase();
  const nameClean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const catJoined = categories.join(' ').toLowerCase();

  // Dry powders (milk powder, cocoa powder, instant drinks) are always solid grams
  if (
    catJoined.includes('dried') ||
    catJoined.includes('powder') ||
    /\b(polvo|poudre|powder|cocoa|cacao)\b/.test(nameClean)
  ) {
    return false;
  }

  if (unitLower === 'ml' || unitLower === 'l' || unitLower === 'cl') return true;
  if (/\b\d+(?:[.,]\d+)?\s*(ml|l|lt|litros?|cl)\b/.test(qtyLower)) return true;

  if (
    catJoined.includes('en:milks') ||
    catJoined.includes('en:beverages') ||
    catJoined.includes('en:juices') ||
    catJoined.includes('en:oils') ||
    catJoined.includes('en:plant-based-beverages') ||
    catJoined.includes('en:drinking-yogurts')
  ) {
    // Yogurt in solid tubs is sometimes tagged en:beverages-and-beverages-preparations; check yogurt + g
    if (catJoined.includes('yogurt') && unitLower === 'g') return false;
    return true;
  }

  return /\b(leche|jugo|nectar|bebida|gaseosa|aceite|vinagre)\b/.test(nameClean);
}

function buildSmartPortions(
  name: string,
  unit: FoodUnit,
  productQty: number,
  servingQty: number,
  servingLabelRaw: string | undefined,
  categories: string[],
): FoodPortion[] {
  const portions: FoodPortion[] = [];
  const seenGrams = new Set<number>();
  const add = (label: string, grams: number) => {
    const rounded = Math.round(grams * 10) / 10;
    if (!Number.isFinite(rounded) || rounded < 1 || rounded > 5000) return;
    if (seenGrams.has(rounded)) return;
    seenGrams.add(rounded);
    portions.push({ label, grams: rounded });
  };

  const catJoined = categories.join(' ').toLowerCase();
  const nameLower = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // 1. Label serving size first (exact manufacturer serving!)
  if (Number.isFinite(servingQty) && servingQty >= 1 && servingQty <= 2000) {
    const shortServing = servingLabelRaw?.trim().slice(0, 22);
    const label = shortServing ? `1 porción (${shortServing})` : '1 porción etiqueta';
    add(label, servingQty);
  }

  if (unit === 'ml') {
    const isOil = catJoined.includes('oil') || nameLower.includes('aceite');
    if (isOil) {
      add('1 cucharadita', 5);
      add('1 cucharada', 15);
    } else {
      add('1/2 taza', 120);
      add('1 taza', 240);
      add('1 vaso', 250);
      add('1 chorro', 30);
    }

    if (Number.isFinite(productQty) && productQty >= 100 && productQty <= 2000) {
      if (productQty >= 400) {
        add('1/4 envase', productQty / 4);
        add('1/2 envase', productQty / 2);
      }
      add('Envase completo', productQty);
    }
    return portions;
  }

  // Solid packaged foods
  if (Number.isFinite(productQty) && productQty >= 10 && productQty <= 250) {
    add('1 paquete completo', productQty);
    if (productQty >= 24) {
      add('1/2 paquete', productQty / 2);
    }
  } else if (Number.isFinite(productQty) && productQty > 250 && productQty <= 1000) {
    add('1/4 envase', productQty / 4);
    add('1/2 envase', productQty / 2);
  }

  if (
    catJoined.includes('spread') ||
    catJoined.includes('butter') ||
    catJoined.includes('jam') ||
    catJoined.includes('honey') ||
    catJoined.includes('sauce') ||
    /\b(mantequilla|margarina|mermelada|miel|mayonesa|crema de mani)\b/.test(nameLower)
  ) {
    add('1 cucharadita', 5);
    add('1 cucharada', 15);
  } else if (catJoined.includes('bread') || /\b(pan|tostada)\b/.test(nameLower)) {
    add('1 rebanada', 28);
    add('2 rebanadas', 56);
  } else if (catJoined.includes('cheese') || /\b(queso|jamon)\b/.test(nameLower)) {
    add('1 tajada', 25);
    add('2 tajadas', 50);
  } else if (catJoined.includes('yogurt') || /\byogur/.test(nameLower)) {
    add('1/2 taza', 120);
    add('1 taza', 200);
  } else if (
    catJoined.includes('cereal') ||
    catJoined.includes('oat') ||
    catJoined.includes('dried') ||
    catJoined.includes('powder') ||
    /\b(avena|cereal|granola|polvo|cocoa)\b/.test(nameLower)
  ) {
    add('1 cucharada', 10);
    add('1/2 taza', 40);
  } else if (
    catJoined.includes('biscuit') ||
    catJoined.includes('cookie') ||
    /\b(galleta|rellenita)\b/.test(nameLower)
  ) {
    add('1 galleta aprox.', 10);
  }

  return portions;
}

export function parseOpenFoodFactsResponse(
  code: string,
  payload: OpenFoodFactsPayload,
): Food | null {
  const cleanCode = code.trim();
  if (!isValidBarcode(cleanCode)) return null;

  const nutriments = payload?.product?.nutriments;
  if (payload?.status !== 1 || !nutriments) return null;

  let k = Number(nutriments['energy-kcal_100g']);
  if (!Number.isFinite(k)) {
    const kj = Number(nutriments['energy-kj_100g'] ?? nutriments['energy_100g']);
    if (Number.isFinite(kj) && kj >= 0) {
      k = kj / 4.184;
    }
  }

  const p = Number(nutriments['proteins_100g'] ?? 0);
  const c = Number(nutriments['carbohydrates_100g'] ?? 0);
  const f = Number(nutriments['fat_100g'] ?? 0);

  if (
    ![k, p, c, f].every((v) => Number.isFinite(v) && v >= 0) ||
    k > 1000 ||
    Math.max(p, c, f) > 100
  ) {
    return null;
  }

  const baseName =
    payload.product?.product_name_es ||
    payload.product?.product_name ||
    `Producto ${cleanCode}`;
  const brand = payload.product?.brands?.split(',')[0]?.trim();
  const combinedName =
    brand && !baseName.toLowerCase().includes(brand.toLowerCase())
      ? `${baseName} (${brand})`
      : baseName;

  const rawName = String(combinedName)
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 90);

  const rawImage =
    payload.product?.image_front_small_url || payload.product?.image_front_thumb_url;
  const imageUrl =
    typeof rawImage === 'string' && /^https:\/\/[^\s]+$/i.test(rawImage.trim())
      ? rawImage.trim()
      : undefined;

  const categories = payload.product?.categories_tags ?? [];
  const isLiquid = detectLiquidProduct(
    rawName,
    payload.product?.product_quantity_unit,
    payload.product?.quantity,
    categories,
  );
  const unit: FoodUnit = isLiquid ? 'ml' : 'g';

  let productQty = Number(payload.product?.product_quantity);
  if (
    Number.isFinite(productQty) &&
    payload.product?.product_quantity_unit?.toLowerCase() === 'l' &&
    productQty <= 10
  ) {
    productQty = productQty * 1000;
  }
  const servingQty = Number(payload.product?.serving_quantity);

  const portions = buildSmartPortions(
    rawName,
    unit,
    productQty,
    servingQty,
    payload.product?.serving_size,
    categories,
  );

  return {
    id: `off-${cleanCode}`,
    name: rawName || `Producto ${cleanCode}`,
    emoji: isLiquid ? '🥛' : '📦',
    k: Math.round(k * 10) / 10,
    p: Math.round(p * 10) / 10,
    c: Math.round(c * 10) / 10,
    f: Math.round(f * 10) / 10,
    unit,
    category: 'Escaneados',
    barcode: cleanCode,
    imageUrl,
    portions: portions.length > 0 ? portions : undefined,
    source: {
      name: 'Open Food Facts',
      code: cleanCode,
      url: `https://world.openfoodfacts.org/product/${cleanCode}`,
    },
  };
}

export async function fetchProductByBarcode(
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Food | null> {
  const cleanCode = code.trim();
  if (!isValidBarcode(cleanCode)) {
    throw new Error('El código de barras debe tener entre 8 y 14 dígitos.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${cleanCode}.json?fields=product_name,product_name_es,brands,quantity,product_quantity,product_quantity_unit,serving_size,serving_quantity,categories_tags,image_front_small_url,image_front_thumb_url,nutriments`;
    const response = await fetchImpl(url, {
      headers: { 'User-Agent': 'NutraMobile/3.0 (personal nutrition diary)' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error('No se pudo consultar Open Food Facts.');
    }
    const payload = (await response.json()) as OpenFoodFactsPayload;
    return parseOpenFoodFactsResponse(cleanCode, payload);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('La consulta tardó demasiado. Revisa tu conexión e intenta de nuevo.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
