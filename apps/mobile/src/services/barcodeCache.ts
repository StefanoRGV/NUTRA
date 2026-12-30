import {
  fetchProductByBarcode,
  isValidBarcode,
  type Food,
  type FoodPortion,
  type FoodSource,
  type FoodUnit,
} from '@nutra/core';
import { getFoodByBarcode, upsertFood } from '../db/repository';

export type BarcodeCacheLayer = 'local' | 'global' | 'openfoodfacts';

export interface BarcodeLookupResult {
  food: Food | null;
  layer: BarcodeCacheLayer | null;
}

interface RemoteBarcodeRow {
  barcode: string;
  name: string;
  emoji: string;
  k: number;
  p: number;
  c: number;
  f: number;
  unit?: string;
  image_url?: string | null;
  portions_json?: FoodPortion[] | null;
  source_json?: FoodSource | null;
}

export interface GlobalCacheConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  fetchImpl?: typeof fetch;
}

function getEnvGlobalConfig(): GlobalCacheConfig {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return {
    supabaseUrl: url || undefined,
    supabaseAnonKey: key || undefined,
  };
}

export async function fetchFromGlobalCache(
  code: string,
  config: GlobalCacheConfig = getEnvGlobalConfig(),
): Promise<Food | null> {
  if (!config.supabaseUrl || !config.supabaseAnonKey) return null;
  const fetchImpl = config.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const url = `${config.supabaseUrl}/rest/v1/barcode_catalog?barcode=eq.${encodeURIComponent(code)}&select=*&limit=1`;
    const res = await fetchImpl(url, {
      headers: {
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${config.supabaseAnonKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as RemoteBarcodeRow[];
    const row = rows[0];
    if (!row || !Number.isFinite(row.k)) return null;

    return {
      id: `off-${row.barcode}`,
      name: row.name,
      emoji: row.emoji || (row.unit === 'ml' ? '🥛' : '📦'),
      k: row.k,
      p: row.p,
      c: row.c,
      f: row.f,
      unit: row.unit === 'ml' ? ('ml' as FoodUnit) : 'g',
      category: 'Escaneados',
      barcode: row.barcode,
      imageUrl: row.image_url ?? undefined,
      portions: Array.isArray(row.portions_json) ? row.portions_json : undefined,
      source: row.source_json ?? {
        name: 'Caché global Nutra',
        code: row.barcode,
      },
    };
  } catch {
    // Graceful fallback: never block scanning if global cache is unreachable
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function publishToGlobalCache(
  food: Food,
  config: GlobalCacheConfig = getEnvGlobalConfig(),
): Promise<boolean> {
  if (!config.supabaseUrl || !config.supabaseAnonKey || !food.barcode) return false;
  const fetchImpl = config.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const url = `${config.supabaseUrl}/rest/v1/barcode_catalog`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${config.supabaseAnonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates,return=minimal',
      },
      body: JSON.stringify({
        barcode: food.barcode,
        name: food.name.slice(0, 90),
        emoji: food.emoji,
        k: food.k,
        p: food.p,
        c: food.c,
        f: food.f,
        unit: food.unit === 'ml' ? 'ml' : 'g',
        image_url: food.imageUrl ?? null,
        portions_json: food.portions ?? null,
        source_json: food.source ?? null,
      }),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * 3-tier barcode resolution:
 * L1: Local SQLite on device (< 1 ms, offline)
 * L2: Global Supabase shared cache (saves external API calls for all users)
 * L3: Open Food Facts API (publishes back to L2 + caches in L1)
 */
export async function lookupBarcodeWithCache(
  rawCode: string,
  config: GlobalCacheConfig = getEnvGlobalConfig(),
): Promise<BarcodeLookupResult> {
  const code = rawCode.trim();
  if (!isValidBarcode(code)) {
    throw new Error('El código de barras debe tener entre 8 y 14 dígitos.');
  }

  // L1: Local SQLite
  const local = await getFoodByBarcode(code);
  const needsUpgrade = Boolean(
    local && !local.isCustom && (!local.portions || local.portions.length === 0),
  );
  if (local && !needsUpgrade) {
    return { food: local, layer: 'local' };
  }

  // L2: Global Supabase cache
  const globalHit = await fetchFromGlobalCache(code, config);
  if (globalHit) {
    await upsertFood(globalHit);
    return { food: globalHit, layer: 'global' };
  }

  // L3: Open Food Facts
  const fetched = await fetchProductByBarcode(code, config.fetchImpl);
  if (fetched) {
    await upsertFood(fetched);
    // Fire-and-forget publish to global cache so all users benefit on next scan
    publishToGlobalCache(fetched, config).catch(() => {});
    return { food: fetched, layer: 'openfoodfacts' };
  }

  // If offline or OFF didn't respond but we had an older local copy, keep using it
  if (local) {
    return { food: local, layer: 'local' };
  }

  return { food: null, layer: null };
}
