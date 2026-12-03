-- ============================================================================
-- MedFlow: staff (MRs) and their commission on collections
-- ============================================================================
-- Run after 20261203000005_accounts_ledger.sql. Safe to re-run.
--
-- 1. Staff / MRs with a default commission %       (staff)
-- 2. Each customer can have an assigned MR (and its own commission %);
--    each order remembers the MR who held the customer when it was billed.
-- 3. Commission is earned on money collected: every receipt amount cleared
--    against a bill of that MR's order. Credit notes don't earn commission.
--    v_commission_lines lists it; commission_payouts marks a month paid.
--
-- Nothing is deleted.
-- ============================================================================

BEGIN;

-- ── 1. Staff ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.staff (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id    uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name           text NOT NULL CHECK (length(trim(name)) > 0),
  phone          text,
  role           text NOT NULL DEFAULT 'MR',
  commission_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK (commission_pct >= 0 AND commission_pct <= 100),
  is_active      boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_business_name_key ON public.staff (business_id, lower(name));

ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_select" ON public.staff;
DROP POLICY IF EXISTS "staff_insert_admin" ON public.staff;
DROP POLICY IF EXISTS "staff_update_admin" ON public.staff;
DROP POLICY IF EXISTS "staff_delete_admin" ON public.staff;
CREATE POLICY "staff_select" ON public.staff FOR SELECT TO authenticated
  USING (business_id = public.get_my_business_id());
CREATE POLICY "staff_insert_admin" ON public.staff FOR INSERT TO authenticated
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin());
CREATE POLICY "staff_update_admin" ON public.staff FOR UPDATE TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin())
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin());
CREATE POLICY "staff_delete_admin" ON public.staff FOR DELETE TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin());


-- ── 2. Assignment ───────────────────────────────────────────────────────────

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS assigned_staff_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS commission_pct    numeric(5,2) CHECK (commission_pct IS NULL OR (commission_pct >= 0 AND commission_pct <= 100));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS staff_id uuid REFERENCES public.staff(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS orders_staff_idx ON public.orders (staff_id);
CREATE INDEX IF NOT EXISTS customers_staff_idx ON public.customers (assigned_staff_id);

-- New orders take the customer's MR.
CREATE OR REPLACE FUNCTION public.trg_order_staff()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.staff_id IS NULL THEN
    SELECT assigned_staff_id INTO NEW.staff_id FROM customers WHERE id = NEW.customer_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS order_staff ON public.orders;
CREATE TRIGGER order_staff BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_order_staff();

-- Assigning an MR to a customer also gives them that customer's open bills
-- (money still due) that had no MR yet, so collections on those bills earn
-- commission. Paid bills and bills already credited to someone stay put.
CREATE OR REPLACE FUNCTION public.trg_customer_staff()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.assigned_staff_id IS NOT NULL AND NEW.assigned_staff_id IS DISTINCT FROM OLD.assigned_staff_id THEN
    IF NOT EXISTS (SELECT 1 FROM staff WHERE id = NEW.assigned_staff_id AND business_id = NEW.business_id) THEN
      RAISE EXCEPTION 'That staff member belongs to another business';
    END IF;
    UPDATE orders SET staff_id = NEW.assigned_staff_id
     WHERE customer_id = NEW.id AND staff_id IS NULL
       AND total_amount - amount_received - amount_credited > 0;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS customer_staff ON public.customers;
CREATE TRIGGER customer_staff AFTER UPDATE OF assigned_staff_id ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.trg_customer_staff();


-- ── 3. Commission ───────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.commission_payouts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  staff_id    uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  month       date NOT NULL CHECK (extract(day FROM month) = 1),
  amount      numeric(14,2) NOT NULL CHECK (amount >= 0),
  paid_on     date NOT NULL DEFAULT CURRENT_DATE,
  notes       text,
  created_by  uuid REFERENCES public.profiles(id) DEFAULT auth.uid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (staff_id, month)
);
ALTER TABLE public.commission_payouts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "payouts_select_admin" ON public.commission_payouts;
DROP POLICY IF EXISTS "payouts_write_admin" ON public.commission_payouts;
CREATE POLICY "payouts_select_admin" ON public.commission_payouts FOR SELECT TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin());
CREATE POLICY "payouts_write_admin" ON public.commission_payouts FOR ALL TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin())
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin());

-- One line per receipt amount cleared against an MR's bill.
CREATE OR REPLACE VIEW public.v_commission_lines WITH (security_invoker = true) AS
SELECT p.business_id, o.staff_id, s.name AS staff_name,
       date_trunc('month', p.payment_date)::date AS month,
       p.payment_date, p.id AS payment_id,
       r.id AS receipt_id, r.receipt_no,
       o.id AS order_id, o.bill_number,
       c.id AS customer_id, c.business_name AS customer_name,
       p.amount AS collected,
       COALESCE(c.commission_pct, s.commission_pct) AS rate,
       round(p.amount * COALESCE(c.commission_pct, s.commission_pct) / 100, 2) AS commission
  FROM payments p
  JOIN receipts r  ON r.id = p.receipt_id AND r.status = 'Active'
  JOIN orders o    ON o.id = p.order_id
  JOIN staff s     ON s.id = o.staff_id
  JOIN customers c ON c.id = o.customer_id;


COMMIT;
