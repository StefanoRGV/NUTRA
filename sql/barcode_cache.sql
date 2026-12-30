-- Caché global de productos escaneados (L2) para todos los usuarios de Nutra.
-- Ejecuta este script una sola vez en el SQL Editor de tu proyecto Supabase.

BEGIN;

CREATE TABLE IF NOT EXISTS public.barcode_catalog (
  barcode text PRIMARY KEY CHECK (barcode ~ '^\d{8,14}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 90),
  emoji text NOT NULL DEFAULT '📦',
  k real NOT NULL CHECK (k >= 0 AND k <= 1000),
  p real NOT NULL CHECK (p >= 0 AND p <= 100),
  c real NOT NULL CHECK (c >= 0 AND c <= 100),
  f real NOT NULL CHECK (f >= 0 AND f <= 100),
  unit text NOT NULL DEFAULT 'g' CHECK (unit IN ('g', 'ml')),
  image_url text,
  portions_json jsonb,
  source_json jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_barcode_catalog_updated
  ON public.barcode_catalog (updated_at DESC);

ALTER TABLE public.barcode_catalog ENABLE ROW LEVEL SECURITY;

-- Cualquier instancia de Nutra puede leer el caché global de códigos de barras.
DROP POLICY IF EXISTS "barcode_catalog_select" ON public.barcode_catalog;
CREATE POLICY "barcode_catalog_select"
  ON public.barcode_catalog
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Cualquier instancia puede contribuir nuevos productos escaneados (sin sobrescribir ni borrar).
DROP POLICY IF EXISTS "barcode_catalog_insert" ON public.barcode_catalog;
CREATE POLICY "barcode_catalog_insert"
  ON public.barcode_catalog
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

COMMIT;
