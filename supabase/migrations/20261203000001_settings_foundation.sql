-- ============================================================================
-- MedFlow — Settings foundation
-- ============================================================================
-- Run once in Supabase Dashboard → SQL Editor. Safe to re-run.
--
-- 1. Role helpers (owner/admin) for admin-only writes
-- 2. Delivery partners (logistics_companies) become per-business
-- 3. Editable medicine categories  (product_categories)
-- 4. Editable customer types        (customer_types)
-- 5. Owners/admins can edit their business profile
-- 6. New businesses get the default lists automatically
--
-- Nothing is deleted. Existing orders, products and customers keep working.
-- ============================================================================

BEGIN;

-- ── 1. Role helpers ─────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role::text FROM public.profiles WHERE id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.is_business_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.get_my_role() IN ('owner', 'admin'), false)
$$;


-- ── 2. Delivery partners per business ───────────────────────────────────────

ALTER TABLE public.logistics_companies
  ADD COLUMN IF NOT EXISTS business_id  uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS contact_name text,
  ADD COLUMN IF NOT EXISTS phone        text,
  ADD COLUMN IF NOT EXISTS tracking_url text,
  ADD COLUMN IF NOT EXISTS sort_order   integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at   timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS logistics_companies_business_idx
  ON public.logistics_companies (business_id);

-- The old table had one shared list, so name was unique across everyone.
-- Per business, the same partner (e.g. DTDC) must exist once per business.
ALTER TABLE public.logistics_companies DROP CONSTRAINT IF EXISTS logistics_companies_name_key;
DROP INDEX IF EXISTS public.logistics_companies_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS logistics_companies_business_name_key
  ON public.logistics_companies (business_id, lower(name));

-- Give every business its own copy of the old shared list (only once).
INSERT INTO public.logistics_companies (business_id, name, is_active, sort_order)
SELECT b.id, g.name, g.is_active, 0
FROM public.businesses b
CROSS JOIN public.logistics_companies g
WHERE g.business_id IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.logistics_companies x
    WHERE x.business_id = b.id AND lower(x.name) = lower(g.name)
  );

-- Point existing orders at their business's own copy.
UPDATE public.orders o
SET logistics_company_id = own.id
FROM public.logistics_companies g, public.logistics_companies own
WHERE o.logistics_company_id = g.id
  AND g.business_id IS NULL
  AND own.business_id = o.business_id
  AND lower(own.name) = lower(g.name);

-- The old shared rows stay in the table (business_id NULL) but are no longer
-- visible to anyone through the policies below.

DROP POLICY IF EXISTS "logistics_select_authenticated" ON public.logistics_companies;
DROP POLICY IF EXISTS "logistics_select_own_business"  ON public.logistics_companies;
DROP POLICY IF EXISTS "logistics_write_admin"          ON public.logistics_companies;
DROP POLICY IF EXISTS "logistics_update_admin"         ON public.logistics_companies;
DROP POLICY IF EXISTS "logistics_delete_admin"         ON public.logistics_companies;

CREATE POLICY "logistics_select_own_business"
  ON public.logistics_companies FOR SELECT TO authenticated
  USING (business_id = public.get_my_business_id());

CREATE POLICY "logistics_write_admin"
  ON public.logistics_companies FOR INSERT TO authenticated
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin());

CREATE POLICY "logistics_update_admin"
  ON public.logistics_companies FOR UPDATE TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin())
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin());

CREATE POLICY "logistics_delete_admin"
  ON public.logistics_companies FOR DELETE TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin());


-- ── 3 & 4. Editable lookup tables ───────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.product_categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  code        text NOT NULL,
  name        text NOT NULL,
  description text,
  color       text NOT NULL DEFAULT '#6B7280',
  sort_order  integer NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, code)
);

CREATE TABLE IF NOT EXISTS public.customer_types (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  code        text NOT NULL,
  name        text NOT NULL,
  description text,
  color       text NOT NULL DEFAULT '#6B7280',
  sort_order  integer NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, code)
);

ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_types     ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['product_categories', 'customer_types'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select_own', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_insert_admin', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_update_admin', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_delete_admin', t);

    EXECUTE format($p$CREATE POLICY %I ON public.%I FOR SELECT TO authenticated
      USING (business_id = public.get_my_business_id())$p$, t || '_select_own', t);
    EXECUTE format($p$CREATE POLICY %I ON public.%I FOR INSERT TO authenticated
      WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin())$p$, t || '_insert_admin', t);
    EXECUTE format($p$CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated
      USING (business_id = public.get_my_business_id() AND public.is_business_admin())
      WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin())$p$, t || '_update_admin', t);
    EXECUTE format($p$CREATE POLICY %I ON public.%I FOR DELETE TO authenticated
      USING (business_id = public.get_my_business_id() AND public.is_business_admin())$p$, t || '_delete_admin', t);
  END LOOP;
END $$;

-- Default lists, matching what the app used to hard-code.
CREATE OR REPLACE FUNCTION public.seed_business_defaults(p_business_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.product_categories (business_id, code, name, description, color, sort_order)
  VALUES
    (p_business_id, 'NRX',    'NRX',        'Narcotic & Controlled', '#EF4444', 1),
    (p_business_id, 'RX',     'RX',         'Prescription Only',     '#3B82F6', 2),
    (p_business_id, 'SCH_H',  'Schedule H', 'Regulated Medicines',   '#F59E0B', 3),
    (p_business_id, 'OTHERS', 'Others',     'OTC & General',         '#10B981', 4)
  ON CONFLICT (business_id, code) DO NOTHING;

  INSERT INTO public.customer_types (business_id, code, name, description, color, sort_order)
  VALUES
    (p_business_id, 'Pharmacy',     'Pharmacy',     'Retail pharmacy / medical store', '#7C3AED', 1),
    (p_business_id, 'Hospital',     'Hospital',     'Hospital or nursing home',        '#EF4444', 2),
    (p_business_id, 'Clinic',       'Clinic',       'Doctor''s clinic',                '#3B82F6', 3),
    (p_business_id, 'Rehab',        'Rehab',        'Rehabilitation center',           '#F59E0B', 4),
    (p_business_id, 'Wholesaler',   'Wholesaler',   'Wholesale distributor',           '#6B7280', 5),
    (p_business_id, 'De-Addiction', 'De-Addiction', 'De-addiction center',             '#10B981', 6)
  ON CONFLICT (business_id, code) DO NOTHING;
$$;

REVOKE ALL ON FUNCTION public.seed_business_defaults(uuid) FROM PUBLIC, anon, authenticated;

SELECT public.seed_business_defaults(id) FROM public.businesses;

CREATE OR REPLACE FUNCTION public.trg_seed_business_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.seed_business_defaults(NEW.id);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS seed_business_defaults ON public.businesses;
CREATE TRIGGER seed_business_defaults
  AFTER INSERT ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.trg_seed_business_defaults();


-- ── Let products.category and customers.customer_type hold new codes ────────
-- Those columns were limited to the fixed values, either by a CHECK
-- constraint or by a Postgres enum type. CHECK constraints on them are
-- dropped. If a column is an enum, a trigger adds each new code to the enum
-- when it is created in Settings, so no view has to be rebuilt.

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname, cl.relname
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    JOIN pg_attribute a ON a.attrelid = cl.oid AND a.attnum = ANY (c.conkey)
    WHERE n.nspname = 'public'
      AND c.contype = 'c'
      AND ((cl.relname = 'products'  AND a.attname = 'category')
        OR (cl.relname = 'customers' AND a.attname = 'customer_type'))
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', r.relname, r.conname);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.allow_lookup_code(p_table text, p_column text, p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_enum regtype;
BEGIN
  SELECT a.atttypid::regtype INTO v_enum
  FROM pg_attribute a
  JOIN pg_type t ON t.oid = a.atttypid
  WHERE a.attrelid = format('public.%I', p_table)::regclass
    AND a.attname = p_column
    AND t.typtype = 'e';

  IF v_enum IS NOT NULL THEN
    EXECUTE format('ALTER TYPE %s ADD VALUE IF NOT EXISTS %L', v_enum, p_code);
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.allow_lookup_code(text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_allow_category_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.allow_lookup_code('products', 'category', NEW.code);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.trg_allow_customer_type_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.allow_lookup_code('customers', 'customer_type', NEW.code);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS allow_category_code ON public.product_categories;
CREATE TRIGGER allow_category_code
  AFTER INSERT ON public.product_categories
  FOR EACH ROW EXECUTE FUNCTION public.trg_allow_category_code();

DROP TRIGGER IF EXISTS allow_customer_type_code ON public.customer_types;
CREATE TRIGGER allow_customer_type_code
  AFTER INSERT ON public.customer_types
  FOR EACH ROW EXECUTE FUNCTION public.trg_allow_customer_type_code();

-- Codes are what products and customers store, so they can't be renamed.
-- (The display name can be changed freely.)
CREATE OR REPLACE FUNCTION public.trg_lock_lookup_code()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.code IS DISTINCT FROM OLD.code THEN
    RAISE EXCEPTION 'The code of a category or customer type cannot be changed';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS lock_code ON public.product_categories;
CREATE TRIGGER lock_code BEFORE UPDATE ON public.product_categories
  FOR EACH ROW EXECUTE FUNCTION public.trg_lock_lookup_code();

DROP TRIGGER IF EXISTS lock_code ON public.customer_types;
CREATE TRIGGER lock_code BEFORE UPDATE ON public.customer_types
  FOR EACH ROW EXECUTE FUNCTION public.trg_lock_lookup_code();


-- ── 5. Business profile edits by owner/admin ───────────────────────────────

DROP POLICY IF EXISTS "businesses_update_admin" ON public.businesses;
CREATE POLICY "businesses_update_admin"
  ON public.businesses FOR UPDATE TO authenticated
  USING (id = public.get_my_business_id() AND public.is_business_admin())
  WITH CHECK (id = public.get_my_business_id() AND public.is_business_admin());

COMMIT;
