-- ============================================================================
-- MedFlow: commission per bill, and payments to staff
-- ============================================================================
-- Run after 20261203000006_staff_commission.sql. Safe to re-run.
--
-- 1. Each bill can override the MR's commission:
--      commission_type = 'percent' -> commission_value % of what is collected
--      commission_type = 'amount'  -> a fixed ₹ commission_value for the bill,
--                                     earned in step with collection (half the
--                                     bill collected = half the commission)
--      empty                       -> the customer's rate, else the MR's rate
-- 2. staff_payments: pay an MR any amount, any day. Earlier "marked paid"
--    months are copied in once, so nothing is lost.
-- 3. v_commission_lines now follows the bill's own commission;
--    v_staff_balances gives earned, paid and balance per staff member.
--
-- Nothing is deleted.
-- ============================================================================

BEGIN;

-- ── 1. Commission per bill ──────────────────────────────────────────────────

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS commission_type  text,
  ADD COLUMN IF NOT EXISTS commission_value numeric(14,2);

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_commission_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_commission_check CHECK (
  (commission_type IS NULL AND commission_value IS NULL)
  OR (commission_type = 'percent' AND commission_value >= 0 AND commission_value <= 100)
  OR (commission_type = 'amount' AND commission_value >= 0)
);


-- ── 2. Payments to staff ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.staff_payments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id      uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  staff_id         uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  amount           numeric(14,2) NOT NULL CHECK (amount > 0),
  paid_on          date NOT NULL DEFAULT CURRENT_DATE,
  mode             text,
  reference        text,
  notes            text,
  from_payout_id   uuid UNIQUE,
  created_by       uuid REFERENCES public.profiles(id) DEFAULT auth.uid(),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS staff_payments_staff_idx ON public.staff_payments (staff_id, paid_on);

ALTER TABLE public.staff_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_payments_admin" ON public.staff_payments;
CREATE POLICY "staff_payments_admin" ON public.staff_payments FOR ALL TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin())
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin());

-- Months already marked paid become payments (once).
INSERT INTO public.staff_payments (business_id, staff_id, amount, paid_on, notes, from_payout_id, created_by, created_at)
SELECT p.business_id, p.staff_id, p.amount, p.paid_on,
       COALESCE(NULLIF(p.notes, ''), 'Commission for ' || to_char(p.month, 'Mon YYYY')), p.id, p.created_by, p.created_at
  FROM public.commission_payouts p
 WHERE p.amount > 0
ON CONFLICT (from_payout_id) DO NOTHING;


-- ── 3. Views ────────────────────────────────────────────────────────────────

DROP VIEW IF EXISTS public.v_staff_balances;
DROP VIEW IF EXISTS public.v_commission_lines;

-- One line per receipt amount cleared against an MR's bill.
-- basis: 'amount' (fixed ₹ on the bill), 'percent' (bill's own %),
-- 'customer' (customer's rate) or 'staff' (MR's rate).
CREATE VIEW public.v_commission_lines WITH (security_invoker = true) AS
SELECT p.business_id, o.staff_id, s.name AS staff_name,
       date_trunc('month', p.payment_date)::date AS month,
       p.payment_date, p.id AS payment_id,
       r.id AS receipt_id, r.receipt_no,
       o.id AS order_id, o.bill_number, o.total_amount AS bill_amount,
       c.id AS customer_id, c.business_name AS customer_name,
       p.amount AS collected,
       CASE WHEN o.commission_type = 'amount' THEN 'amount'
            WHEN o.commission_type = 'percent' THEN 'percent'
            WHEN c.commission_pct IS NOT NULL THEN 'customer'
            ELSE 'staff' END AS basis,
       o.commission_value AS bill_commission,
       round(CASE WHEN o.commission_type = 'amount' THEN o.commission_value * 100 / NULLIF(o.total_amount, 0)
                  WHEN o.commission_type = 'percent' THEN o.commission_value
                  ELSE COALESCE(c.commission_pct, s.commission_pct) END, 2) AS rate,
       round(CASE WHEN o.commission_type = 'amount' THEN COALESCE(p.amount * o.commission_value / NULLIF(o.total_amount, 0), 0)
                  WHEN o.commission_type = 'percent' THEN p.amount * o.commission_value / 100
                  ELSE p.amount * COALESCE(c.commission_pct, s.commission_pct) / 100 END, 2) AS commission
  FROM payments p
  JOIN receipts r  ON r.id = p.receipt_id AND r.status = 'Active'
  JOIN orders o    ON o.id = p.order_id
  JOIN staff s     ON s.id = o.staff_id
  JOIN customers c ON c.id = o.customer_id;

-- Earned to date, paid to date and what is still owed, per staff member.
CREATE VIEW public.v_staff_balances WITH (security_invoker = true) AS
SELECT s.business_id, s.id AS staff_id, s.name,
       COALESCE(e.earned, 0) AS earned,
       COALESCE(pd.paid, 0) AS paid,
       COALESCE(e.earned, 0) - COALESCE(pd.paid, 0) AS balance,
       pd.last_paid_on
  FROM staff s
  LEFT JOIN (SELECT staff_id, sum(commission) AS earned FROM public.v_commission_lines GROUP BY staff_id) e ON e.staff_id = s.id
  LEFT JOIN (SELECT staff_id, sum(amount) AS paid, max(paid_on) AS last_paid_on FROM public.staff_payments GROUP BY staff_id) pd ON pd.staff_id = s.id;

COMMIT;
