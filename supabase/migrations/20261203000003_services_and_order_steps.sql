-- ============================================================================
-- MedFlow: delivery services and editable order steps
-- ============================================================================
-- Run after 20261203000001_settings_foundation.sql. Safe to re-run.
--
-- 1. Services per delivery partner (e.g. "Express", "Surface"), and the
--    service picked on an order (orders.logistics_service_id).
-- 2. Order steps per business. The four built-in steps (order form, delivery,
--    signed bill, payment) keep using their existing columns on orders, and
--    can be renamed, reordered or switched off (payment always stays on).
--    Extra steps a business adds are tracked in order_step_progress.
--
-- Nothing is deleted. Existing orders keep working.
-- ============================================================================

BEGIN;

-- ── 1. Delivery services ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.logistics_services (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id          uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  logistics_company_id uuid NOT NULL REFERENCES public.logistics_companies(id) ON DELETE CASCADE,
  name                 text NOT NULL CHECK (length(trim(name)) > 0),
  is_active            boolean NOT NULL DEFAULT true,
  sort_order           integer NOT NULL DEFAULT 0,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (logistics_company_id, name)
);

CREATE INDEX IF NOT EXISTS logistics_services_business_idx ON public.logistics_services (business_id);
CREATE INDEX IF NOT EXISTS logistics_services_company_idx  ON public.logistics_services (logistics_company_id);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS logistics_service_id uuid REFERENCES public.logistics_services(id) ON DELETE SET NULL;

-- A service must belong to the same business as its delivery partner.
CREATE OR REPLACE FUNCTION public.trg_check_logistics_service()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.logistics_companies c
    WHERE c.id = NEW.logistics_company_id AND c.business_id = NEW.business_id
  ) THEN
    RAISE EXCEPTION 'This delivery partner belongs to another business';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS check_logistics_service ON public.logistics_services;
CREATE TRIGGER check_logistics_service BEFORE INSERT OR UPDATE ON public.logistics_services
  FOR EACH ROW EXECUTE FUNCTION public.trg_check_logistics_service();


-- ── 2. Order steps ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.order_steps (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  code        text NOT NULL,
  name        text NOT NULL CHECK (length(trim(name)) > 0),
  description text,
  builtin     text CHECK (builtin IN ('order_form', 'delivery', 'signed_bill', 'payment')),
  color       text NOT NULL DEFAULT '#6B7280',
  sort_order  integer NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, code),
  UNIQUE (business_id, builtin)
);

CREATE INDEX IF NOT EXISTS order_steps_business_idx ON public.order_steps (business_id);

CREATE TABLE IF NOT EXISTS public.order_step_progress (
  order_id    uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  step_id     uuid NOT NULL REFERENCES public.order_steps(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  done        boolean NOT NULL DEFAULT false,
  done_at     timestamptz,
  done_by     uuid DEFAULT auth.uid(),
  PRIMARY KEY (order_id, step_id)
);

CREATE INDEX IF NOT EXISTS order_step_progress_business_idx ON public.order_step_progress (business_id);
CREATE INDEX IF NOT EXISTS order_step_progress_step_idx     ON public.order_step_progress (step_id);

-- Built-in steps: their code and kind are fixed, they can't be deleted,
-- and payment can't be switched off.
CREATE OR REPLACE FUNCTION public.trg_guard_order_step()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.builtin IS NOT NULL THEN
      RAISE EXCEPTION 'Built-in steps can be switched off but not deleted';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.code IS DISTINCT FROM OLD.code OR NEW.builtin IS DISTINCT FROM OLD.builtin THEN
    RAISE EXCEPTION 'The code of an order step cannot be changed';
  END IF;
  IF NEW.builtin = 'payment' AND NOT NEW.is_active THEN
    RAISE EXCEPTION 'The payment step is always on';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_order_step ON public.order_steps;
CREATE TRIGGER guard_order_step BEFORE UPDATE OR DELETE ON public.order_steps
  FOR EACH ROW EXECUTE FUNCTION public.trg_guard_order_step();

-- New steps added from Settings are always custom.
CREATE OR REPLACE FUNCTION public.trg_custom_order_step()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.builtin IS NOT NULL AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    NEW.builtin := NULL;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS custom_order_step ON public.order_steps;
CREATE TRIGGER custom_order_step BEFORE INSERT ON public.order_steps
  FOR EACH ROW EXECUTE FUNCTION public.trg_custom_order_step();

-- Progress rows must point at an order and a step of the same business.
CREATE OR REPLACE FUNCTION public.trg_check_step_progress()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.id = NEW.order_id AND o.business_id = NEW.business_id)
     OR NOT EXISTS (SELECT 1 FROM public.order_steps s WHERE s.id = NEW.step_id AND s.business_id = NEW.business_id AND s.builtin IS NULL) THEN
    RAISE EXCEPTION 'Order and step must belong to your business';
  END IF;
  NEW.done_at := CASE WHEN NEW.done THEN COALESCE(NEW.done_at, now()) ELSE NULL END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS check_step_progress ON public.order_step_progress;
CREATE TRIGGER check_step_progress BEFORE INSERT OR UPDATE ON public.order_step_progress
  FOR EACH ROW EXECUTE FUNCTION public.trg_check_step_progress();


-- ── 3. Row level security ──────────────────────────────────────────────────

ALTER TABLE public.logistics_services   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_steps          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_step_progress  ENABLE ROW LEVEL SECURITY;

-- Everyone in the business can read; owners and admins can change the lists.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['logistics_services', 'order_steps'] LOOP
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

-- Anyone in the business can tick steps on its orders.
DROP POLICY IF EXISTS order_step_progress_all_own ON public.order_step_progress;
CREATE POLICY order_step_progress_all_own ON public.order_step_progress FOR ALL TO authenticated
  USING (business_id = public.get_my_business_id())
  WITH CHECK (business_id = public.get_my_business_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.logistics_services, public.order_steps, public.order_step_progress TO authenticated;


-- ── 4. Default steps for every business, now and in future ─────────────────

CREATE OR REPLACE FUNCTION public.seed_order_steps(p_business_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.order_steps (business_id, code, name, description, builtin, color, sort_order)
  VALUES
    (p_business_id, 'order_form',  'Order form',  'Customer sent the purchase order', 'order_form',  '#3B82F6', 1),
    (p_business_id, 'delivery',    'Delivery',    'Goods delivered to the customer',  'delivery',    '#F59E0B', 2),
    (p_business_id, 'signed_bill', 'Signed bill', 'Signed copy of the bill is back',  'signed_bill', '#8B5CF6', 3),
    (p_business_id, 'payment',     'Payment',     'Bill fully paid',                  'payment',     '#EF4444', 4)
  ON CONFLICT (business_id, code) DO NOTHING;
$$;

REVOKE ALL ON FUNCTION public.seed_order_steps(uuid) FROM PUBLIC, anon, authenticated;

SELECT public.seed_order_steps(id) FROM public.businesses;

CREATE OR REPLACE FUNCTION public.trg_seed_order_steps()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.seed_order_steps(NEW.id);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS seed_order_steps ON public.businesses;
CREATE TRIGGER seed_order_steps AFTER INSERT ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.trg_seed_order_steps();


-- ── 5. Live updates for ticked steps ───────────────────────────────────────

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'order_step_progress') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.order_step_progress;
  END IF;
END $$;

COMMIT;
