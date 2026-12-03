-- ============================================================================
-- MedFlow: accounts (receipts, credit/debit notes, opening balance, ledger)
-- ============================================================================
-- Run after 20261203000004_product_profile_and_photos.sql. Safe to re-run.
--
-- 1. Document numbering per financial year   (document_series)
--    e.g. RCT/26-27/0001, CN/26-27/0001, DN/26-27/0001
-- 2. Credit days and credit limit per customer, default credit days per business
-- 3. Receipts: money received from a customer   (receipts)
-- 4. Credit and debit notes, and opening balances (customer_notes)
-- 5. payments becomes the "settlement" table: each row clears part of a bill
--    (order) or a debit note, from a receipt or a credit note. Existing
--    triggers keep orders.amount_received / payment_status right.
-- 6. Every existing payment is moved over as one receipt each, so history
--    stays complete. Nothing is deleted.
-- 7. Views: customer ledger, open items (bill-wise outstanding), unused
--    credit (advances), customer balances with ageing.
-- 8. Functions the app calls (all-or-nothing): record_receipt,
--    apply_customer_credit, cancel_receipt, create_customer_note,
--    cancel_customer_note, set_opening_balance.
-- ============================================================================

BEGIN;

-- ── 1. Document numbering ───────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.document_series (
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  doc_type    text NOT NULL CHECK (doc_type IN ('receipt', 'credit_note', 'debit_note')),
  fy          text NOT NULL,            -- '26-27'
  prefix      text NOT NULL CHECK (length(trim(prefix)) BETWEEN 1 AND 6),
  next_no     integer NOT NULL DEFAULT 1 CHECK (next_no > 0),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, doc_type, fy)
);

ALTER TABLE public.document_series ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "document_series_select" ON public.document_series;
DROP POLICY IF EXISTS "document_series_update_admin" ON public.document_series;
CREATE POLICY "document_series_select" ON public.document_series FOR SELECT TO authenticated
  USING (business_id = public.get_my_business_id());
-- Owners/admins may change the prefix (and the next number, e.g. to continue
-- from their old software). Rows are created by the functions below.
CREATE POLICY "document_series_update_admin" ON public.document_series FOR UPDATE TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin())
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin());

-- Indian financial year label for a date: 2026-12-03 → '26-27', 2027-02-01 → '26-27'.
CREATE OR REPLACE FUNCTION public.fy_label(p_date date)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT to_char(make_date(y, 1, 1), 'YY') || '-' || to_char(make_date(y + 1, 1, 1), 'YY')
  FROM (SELECT CASE WHEN extract(month FROM p_date) >= 4
                    THEN extract(year FROM p_date)::int
                    ELSE extract(year FROM p_date)::int - 1 END AS y) s
$$;

-- Next number for a document. Locks the series row so two people can't get
-- the same number. Prefix carries over from the latest year, else a default.
CREATE OR REPLACE FUNCTION public._next_doc_no(p_business uuid, p_type text, p_date date)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_fy     text := public.fy_label(p_date);
  v_prefix text;
  v_no     integer;
BEGIN
  SELECT prefix INTO v_prefix FROM document_series
   WHERE business_id = p_business AND doc_type = p_type
   ORDER BY fy DESC LIMIT 1;
  v_prefix := COALESCE(v_prefix, CASE p_type WHEN 'receipt' THEN 'RCT' WHEN 'credit_note' THEN 'CN' ELSE 'DN' END);

  INSERT INTO document_series (business_id, doc_type, fy, prefix, next_no)
  VALUES (p_business, p_type, v_fy, v_prefix, 1)
  ON CONFLICT (business_id, doc_type, fy) DO NOTHING;

  UPDATE document_series SET next_no = next_no + 1, updated_at = now()
   WHERE business_id = p_business AND doc_type = p_type AND fy = v_fy
   RETURNING next_no - 1, prefix INTO v_no, v_prefix;

  RETURN v_prefix || '/' || v_fy || '/' || lpad(v_no::text, 4, '0');
END $$;
REVOKE ALL ON FUNCTION public._next_doc_no(uuid, text, date) FROM PUBLIC, anon, authenticated;


-- ── 2. Credit terms ─────────────────────────────────────────────────────────

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS default_credit_days integer NOT NULL DEFAULT 30 CHECK (default_credit_days BETWEEN 0 AND 365);

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS credit_days  integer CHECK (credit_days IS NULL OR credit_days BETWEEN 0 AND 365),
  ADD COLUMN IF NOT EXISTS credit_limit numeric(14,2) CHECK (credit_limit IS NULL OR credit_limit >= 0);


-- ── 3. Receipts ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.receipts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id   uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id   uuid NOT NULL REFERENCES public.customers(id),
  receipt_no    text NOT NULL,
  receipt_date  date NOT NULL DEFAULT CURRENT_DATE,
  amount        numeric(14,2) NOT NULL CHECK (amount > 0),
  mode          text CHECK (mode IS NULL OR mode IN ('Cash', 'UPI', 'NEFT/RTGS', 'Cheque', 'Card', 'Other')),
  reference     text,
  notes         text,
  status        text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Cancelled')),
  cancelled_at  timestamptz,
  cancelled_by  uuid REFERENCES public.profiles(id),
  cancel_reason text,
  created_by    uuid REFERENCES public.profiles(id) DEFAULT auth.uid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, receipt_no)
);
CREATE INDEX IF NOT EXISTS receipts_customer_idx      ON public.receipts (customer_id, receipt_date);
CREATE INDEX IF NOT EXISTS receipts_business_date_idx ON public.receipts (business_id, receipt_date);

ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "receipts_select" ON public.receipts;
CREATE POLICY "receipts_select" ON public.receipts FOR SELECT TO authenticated
  USING (business_id = public.get_my_business_id());
-- Writes go through record_receipt / cancel_receipt only.


-- ── 4. Credit notes, debit notes and opening balances ──────────────────────

CREATE TABLE IF NOT EXISTS public.customer_notes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id    uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id    uuid NOT NULL REFERENCES public.customers(id),
  -- credit = lowers what the customer owes, debit = raises it
  note_type      text NOT NULL CHECK (note_type IN ('credit', 'debit')),
  -- One opening-balance row per customer (no number, not printable as a note)
  is_opening     boolean NOT NULL DEFAULT false,
  note_no        text NOT NULL,
  note_date      date NOT NULL DEFAULT CURRENT_DATE,
  order_id       uuid REFERENCES public.orders(id) ON DELETE SET NULL,  -- the bill it refers to
  reason         text NOT NULL,
  taxable_amount numeric(14,2) NOT NULL CHECK (taxable_amount >= 0),
  gst_pct        numeric(5,2)  NOT NULL DEFAULT 0 CHECK (gst_pct >= 0 AND gst_pct <= 28),
  gst_amount     numeric(14,2) NOT NULL DEFAULT 0 CHECK (gst_amount >= 0),
  amount         numeric(14,2) NOT NULL CHECK (amount > 0),
  notes          text,
  status         text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Cancelled')),
  cancelled_at   timestamptz,
  cancelled_by   uuid REFERENCES public.profiles(id),
  cancel_reason  text,
  created_by     uuid REFERENCES public.profiles(id) DEFAULT auth.uid(),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS customer_notes_no_key
  ON public.customer_notes (business_id, note_no) WHERE NOT is_opening;
CREATE UNIQUE INDEX IF NOT EXISTS customer_notes_one_opening
  ON public.customer_notes (customer_id) WHERE is_opening AND status = 'Active';
CREATE INDEX IF NOT EXISTS customer_notes_customer_idx ON public.customer_notes (customer_id, note_date);
CREATE INDEX IF NOT EXISTS customer_notes_order_idx    ON public.customer_notes (order_id);

ALTER TABLE public.customer_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "customer_notes_select" ON public.customer_notes;
CREATE POLICY "customer_notes_select" ON public.customer_notes FOR SELECT TO authenticated
  USING (business_id = public.get_my_business_id());


-- ── 5. payments = settlements ───────────────────────────────────────────────

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS receipt_id     uuid REFERENCES public.receipts(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS credit_note_id uuid REFERENCES public.customer_notes(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS debit_note_id  uuid REFERENCES public.customer_notes(id) ON DELETE CASCADE;
ALTER TABLE public.payments ALTER COLUMN order_id DROP NOT NULL;

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_target_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_target_check
  CHECK ((order_id IS NOT NULL) <> (debit_note_id IS NOT NULL));
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_source_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_source_check
  CHECK (NOT (receipt_id IS NOT NULL AND credit_note_id IS NOT NULL));

CREATE INDEX IF NOT EXISTS payments_receipt_idx     ON public.payments (receipt_id);
CREATE INDEX IF NOT EXISTS payments_credit_note_idx ON public.payments (credit_note_id);
CREATE INDEX IF NOT EXISTS payments_debit_note_idx  ON public.payments (debit_note_id);

-- Money actually collected vs. cleared by a credit note, kept on the order.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS amount_credited numeric(14,2) NOT NULL DEFAULT 0 CHECK (amount_credited >= 0);

-- Recompute an order from its settlements. Replaces the old trigger body:
-- credit notes count toward "Paid", bill_cleared follows payment status, and
-- an order that is no longer fully paid (receipt cancelled) reopens.
CREATE OR REPLACE FUNCTION public.fn_sync_order_payment_status()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_order_id uuid;
  v_order    orders%ROWTYPE;
  v_received numeric(14,2);
  v_credited numeric(14,2);
  v_status   text;
BEGIN
  FOR v_order_id IN
    SELECT DISTINCT x FROM unnest(ARRAY[
      CASE WHEN TG_OP <> 'INSERT' THEN OLD.order_id END,
      CASE WHEN TG_OP <> 'DELETE' THEN NEW.order_id END
    ]) AS x WHERE x IS NOT NULL
  LOOP
    SELECT * INTO v_order FROM orders WHERE id = v_order_id;
    CONTINUE WHEN NOT FOUND;

    SELECT COALESCE(SUM(amount) FILTER (WHERE credit_note_id IS NULL), 0),
           COALESCE(SUM(amount) FILTER (WHERE credit_note_id IS NOT NULL), 0)
      INTO v_received, v_credited
      FROM payments WHERE order_id = v_order_id;

    v_credited := LEAST(v_credited, v_order.total_amount);
    v_received := LEAST(v_received, v_order.total_amount - v_credited);

    v_status := CASE
      WHEN v_received + v_credited >= v_order.total_amount AND v_order.total_amount > 0 THEN 'Paid'
      WHEN v_received + v_credited > 0 THEN 'Partially Paid'
      ELSE 'Unpaid' END;

    UPDATE orders SET
      amount_received = v_received,
      amount_credited = v_credited,
      payment_status  = v_status,
      bill_cleared    = (v_status = 'Paid'),
      order_status    = CASE
        WHEN v_status = 'Paid' AND order_form_received AND signed_bill_received AND delivered THEN 'Completed'
        WHEN v_status <> 'Paid' AND order_status = 'Completed' THEN 'Pending'
        ELSE order_status END,
      completed_at    = CASE
        WHEN v_status = 'Paid' AND order_form_received AND signed_bill_received AND delivered AND order_status <> 'Completed' THEN now()
        WHEN v_status <> 'Paid' AND order_status = 'Completed' THEN NULL
        ELSE completed_at END
    WHERE id = v_order_id;
  END LOOP;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_payments_sync ON public.payments;
CREATE TRIGGER trg_payments_sync AFTER INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.fn_sync_order_payment_status();


-- ── 6. Move existing payments over as receipts ─────────────────────────────

DO $$
DECLARE
  r record;
  v_receipt uuid;
BEGIN
  FOR r IN
    SELECT p.* FROM payments p
    WHERE p.receipt_id IS NULL AND p.credit_note_id IS NULL
    ORDER BY p.business_id, p.payment_date, p.created_at
  LOOP
    INSERT INTO receipts (business_id, customer_id, receipt_no, receipt_date, amount, mode, notes, created_by, created_at)
    VALUES (r.business_id, r.customer_id,
            public._next_doc_no(r.business_id, 'receipt', r.payment_date),
            r.payment_date, r.amount, NULL, r.notes, r.recorded_by, r.created_at)
    RETURNING id INTO v_receipt;
    UPDATE payments SET receipt_id = v_receipt WHERE id = r.id;
  END LOOP;
END $$;


-- ── 7. Views ────────────────────────────────────────────────────────────────

-- Every line of a customer's account, in date order. Debit = they owe more.
CREATE OR REPLACE VIEW public.v_customer_ledger WITH (security_invoker = true) AS
  SELECT o.business_id, o.customer_id, o.order_date AS entry_date, o.created_at AS posted_at,
         'bill'::text AS entry_type, o.id AS ref_id, o.bill_number AS doc_no,
         'Sales bill'::text AS narration, o.total_amount AS debit, 0::numeric AS credit
    FROM orders o
  UNION ALL
  SELECT r.business_id, r.customer_id, r.receipt_date, r.created_at,
         'receipt', r.id, r.receipt_no,
         'Receipt' || COALESCE(' · ' || r.mode, '') || COALESCE(' · ' || r.reference, ''),
         0, r.amount
    FROM receipts r WHERE r.status = 'Active'
  UNION ALL
  SELECT n.business_id, n.customer_id, n.note_date, n.created_at,
         CASE WHEN n.is_opening THEN 'opening' WHEN n.note_type = 'credit' THEN 'credit_note' ELSE 'debit_note' END,
         n.id, CASE WHEN n.is_opening THEN NULL ELSE n.note_no END,
         CASE WHEN n.is_opening THEN 'Opening balance'
              ELSE (CASE WHEN n.note_type = 'credit' THEN 'Credit note' ELSE 'Debit note' END) || ' · ' || n.reason END,
         CASE WHEN n.note_type = 'debit'  THEN n.amount ELSE 0 END,
         CASE WHEN n.note_type = 'credit' THEN n.amount ELSE 0 END
    FROM customer_notes n WHERE n.status = 'Active';

-- Bills and debit notes that still have something to collect (bill-wise outstanding).
CREATE OR REPLACE VIEW public.v_customer_open_items WITH (security_invoker = true) AS
WITH items AS (
  SELECT o.business_id, o.customer_id, 'bill'::text AS item_type, o.id AS item_id,
         o.bill_number AS doc_no, o.order_date AS doc_date, o.total_amount AS amount,
         o.amount_received + o.amount_credited AS settled
    FROM orders o
  UNION ALL
  SELECT n.business_id, n.customer_id, CASE WHEN n.is_opening THEN 'opening' ELSE 'debit_note' END,
         n.id, CASE WHEN n.is_opening THEN 'Opening balance' ELSE n.note_no END, n.note_date, n.amount,
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.debit_note_id = n.id), 0)
    FROM customer_notes n WHERE n.note_type = 'debit' AND n.status = 'Active'
)
SELECT i.*, i.amount - i.settled AS due,
       i.doc_date + COALESCE(c.credit_days, b.default_credit_days) AS due_date,
       (CURRENT_DATE - i.doc_date) AS age_days,
       GREATEST(CURRENT_DATE - (i.doc_date + COALESCE(c.credit_days, b.default_credit_days)), 0) AS days_overdue
  FROM items i
  JOIN customers c ON c.id = i.customer_id
  JOIN businesses b ON b.id = i.business_id
 WHERE i.amount - i.settled > 0.004;

-- Receipts and credit notes with money not yet used against a bill (advances).
CREATE OR REPLACE VIEW public.v_customer_unused_credit WITH (security_invoker = true) AS
WITH src AS (
  SELECT r.business_id, r.customer_id, 'receipt'::text AS source_type, r.id AS source_id,
         r.receipt_no AS doc_no, r.receipt_date AS doc_date, r.amount,
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.receipt_id = r.id), 0) AS used
    FROM receipts r WHERE r.status = 'Active'
  UNION ALL
  SELECT n.business_id, n.customer_id, CASE WHEN n.is_opening THEN 'opening' ELSE 'credit_note' END, n.id,
         CASE WHEN n.is_opening THEN 'Opening balance' ELSE n.note_no END, n.note_date, n.amount,
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.credit_note_id = n.id), 0)
    FROM customer_notes n WHERE n.note_type = 'credit' AND n.status = 'Active'
)
SELECT src.*, src.amount - src.used AS unused FROM src WHERE src.amount - src.used > 0.004;

-- One row per customer: balance, advance, outstanding, overdue and ageing.
CREATE OR REPLACE VIEW public.v_customer_balances WITH (security_invoker = true) AS
SELECT c.id AS customer_id, c.business_id, c.business_name, c.city, c.mobile, c.customer_type, c.status,
       COALESCE(c.credit_days, b.default_credit_days) AS credit_days,
       c.credit_limit,
       COALESCE(l.debit, 0) - COALESCE(l.credit, 0) AS balance,
       COALESCE(oi.outstanding, 0) AS outstanding,
       COALESCE(uc.unused, 0) AS unused_credit,
       COALESCE(oi.overdue, 0) AS overdue,
       COALESCE(oi.age_0_30, 0)  AS age_0_30,
       COALESCE(oi.age_31_60, 0) AS age_31_60,
       COALESCE(oi.age_61_90, 0) AS age_61_90,
       COALESCE(oi.age_90_plus, 0) AS age_90_plus,
       COALESCE(oi.open_items, 0) AS open_items,
       oi.oldest_due_date,
       l.last_receipt_date
  FROM customers c
  JOIN businesses b ON b.id = c.business_id
  LEFT JOIN (
    SELECT customer_id, SUM(debit) AS debit, SUM(credit) AS credit,
           MAX(entry_date) FILTER (WHERE entry_type = 'receipt') AS last_receipt_date
      FROM v_customer_ledger GROUP BY customer_id
  ) l ON l.customer_id = c.id
  LEFT JOIN (
    SELECT customer_id, SUM(due) AS outstanding,
           SUM(due) FILTER (WHERE days_overdue > 0) AS overdue,
           SUM(due) FILTER (WHERE age_days <= 30) AS age_0_30,
           SUM(due) FILTER (WHERE age_days BETWEEN 31 AND 60) AS age_31_60,
           SUM(due) FILTER (WHERE age_days BETWEEN 61 AND 90) AS age_61_90,
           SUM(due) FILTER (WHERE age_days > 90) AS age_90_plus,
           COUNT(*) AS open_items,
           MIN(due_date) AS oldest_due_date
      FROM v_customer_open_items GROUP BY customer_id
  ) oi ON oi.customer_id = c.id
  LEFT JOIN (
    SELECT customer_id, SUM(unused) AS unused FROM v_customer_unused_credit GROUP BY customer_id
  ) uc ON uc.customer_id = c.id;

-- Existing views: balance due now also subtracts credit notes. They also
-- become security_invoker, so each user only ever sees their own business
-- through them (before, the views skipped the row-level rules).
CREATE OR REPLACE VIEW public.v_order_management WITH (security_invoker = true) AS
 SELECT o.id AS order_id, o.business_id, o.bill_number, o.order_date, o.order_status, o.payment_status,
    o.total_amount, o.amount_received,
    (o.total_amount - o.amount_received - o.amount_credited) AS balance_due,
    o.order_form_received, o.signed_bill_received, o.delivered, o.bill_cleared, o.completed_at, o.created_at,
    c.id AS customer_id, c.business_name AS customer_name, c.city AS customer_city, c.state AS customer_state,
    c.customer_type, lc.name AS logistics_company_name, o.courier_details,
    (o.order_form_received AND o.signed_bill_received AND o.delivered AND o.bill_cleared AND o.payment_status = 'Paid') AS is_completable
   FROM orders o
   JOIN customers c ON c.id = o.customer_id
   LEFT JOIN logistics_companies lc ON lc.id = o.logistics_company_id
  ORDER BY o.order_date DESC, o.created_at DESC;

CREATE OR REPLACE VIEW public.v_dashboard_summary WITH (security_invoker = true) AS
 SELECT business_id,
    COALESCE(sum(total_amount - amount_received - amount_credited) FILTER (WHERE order_status = 'Pending'), 0) AS total_outstanding,
    count(*) FILTER (WHERE order_status = 'Pending') AS pending_orders_count,
    count(*) FILTER (WHERE order_status = 'Completed') AS completed_orders_count,
    COALESCE(sum(amount_received), 0) AS collected_revenue,
    COALESCE(sum(total_amount), 0) AS total_revenue
   FROM orders o
  GROUP BY business_id;

CREATE OR REPLACE VIEW public.v_customer_financial_summary WITH (security_invoker = true) AS
 SELECT c.id AS customer_id, c.business_id, c.business_name,
    COALESCE(sum(o.total_amount - o.amount_received - o.amount_credited) FILTER (WHERE o.order_status = 'Pending'), 0) AS pending_amount,
    COALESCE(sum(o.amount_received), 0) AS total_received,
    COALESCE(sum(o.total_amount), 0) AS total_ordered,
    count(o.id) FILTER (WHERE o.order_status = 'Pending') AS pending_orders,
    count(o.id) FILTER (WHERE o.order_status = 'Completed') AS completed_orders
   FROM customers c
   LEFT JOIN orders o ON o.customer_id = c.id
  GROUP BY c.id, c.business_id, c.business_name;

CREATE OR REPLACE VIEW public.v_reports_monthly WITH (security_invoker = true) AS
 SELECT business_id,
    date_trunc('month', order_date::timestamptz) AS month,
    count(id) AS total_orders,
    COALESCE(sum(total_amount), 0) AS total_revenue,
    COALESCE(sum(amount_received), 0) AS revenue_received,
    COALESCE(sum(total_amount - amount_received - amount_credited) FILTER (WHERE order_status = 'Pending'), 0) AS pending_payment,
    count(*) FILTER (WHERE order_status = 'Completed') AS completed_orders,
    count(*) FILTER (WHERE order_status = 'Pending') AS pending_orders
   FROM orders o
  GROUP BY business_id, date_trunc('month', order_date::timestamptz)
  ORDER BY date_trunc('month', order_date::timestamptz) DESC;


ALTER VIEW public.v_pending_orders_dashboard SET (security_invoker = true);
ALTER VIEW public.v_orders_summary_counts    SET (security_invoker = true);
ALTER VIEW public.v_reports_daily            SET (security_invoker = true);


-- ── 8. Functions ────────────────────────────────────────────────────────────

-- Checks the customer is in my business and returns that business.
CREATE OR REPLACE FUNCTION public._my_customer_business(p_customer_id uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_business uuid;
BEGIN
  SELECT business_id INTO v_business FROM customers
   WHERE id = p_customer_id AND business_id = get_my_business_id();
  IF v_business IS NULL THEN RAISE EXCEPTION 'Customer not found'; END IF;
  RETURN v_business;
END $$;
REVOKE ALL ON FUNCTION public._my_customer_business(uuid) FROM PUBLIC, anon, authenticated;

-- Settle bills / debit notes from one source (a receipt or a credit note).
-- p_allocations: [{"order_id": "...", "amount": 100}, {"debit_note_id": "...", "amount": 50}]
-- Returns the total settled. Raises if any line is more than what's due.
CREATE OR REPLACE FUNCTION public._settle(
  p_business uuid, p_customer uuid, p_receipt uuid, p_credit_note uuid,
  p_allocations jsonb, p_limit numeric, p_date date
) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a        jsonb;
  v_amt    numeric(14,2);
  v_due    numeric(14,2);
  v_total  numeric(14,2) := 0;
  v_order  uuid;
  v_dnote  uuid;
BEGIN
  FOR a IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) LOOP
    v_amt   := round((a->>'amount')::numeric, 2);
    v_order := NULLIF(a->>'order_id', '')::uuid;
    v_dnote := NULLIF(a->>'debit_note_id', '')::uuid;
    CONTINUE WHEN v_amt IS NULL OR v_amt <= 0;

    IF v_order IS NOT NULL THEN
      SELECT o.total_amount - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.order_id = o.id), 0)
        INTO v_due FROM orders o
       WHERE o.id = v_order AND o.customer_id = p_customer AND o.business_id = p_business
       FOR UPDATE;
    ELSIF v_dnote IS NOT NULL THEN
      SELECT n.amount - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.debit_note_id = n.id), 0)
        INTO v_due FROM customer_notes n
       WHERE n.id = v_dnote AND n.customer_id = p_customer AND n.note_type = 'debit' AND n.status = 'Active'
       FOR UPDATE;
    ELSE
      RAISE EXCEPTION 'Each allocation needs a bill or a debit note';
    END IF;

    IF v_due IS NULL THEN RAISE EXCEPTION 'Bill not found for this customer'; END IF;
    IF v_amt > v_due + 0.004 THEN
      RAISE EXCEPTION 'Amount for a bill is more than its balance due (₹%)', v_due;
    END IF;

    INSERT INTO payments (order_id, debit_note_id, business_id, customer_id, payment_type, amount,
                          payment_date, recorded_by, receipt_id, credit_note_id)
    VALUES (v_order, v_dnote, p_business, p_customer,
            CASE WHEN v_amt >= v_due THEN 'Full' ELSE 'Partial' END, v_amt,
            p_date, auth.uid(), p_receipt, p_credit_note);
    v_total := v_total + v_amt;
  END LOOP;

  IF p_limit IS NOT NULL AND v_total > p_limit + 0.004 THEN
    RAISE EXCEPTION 'Allocated ₹% is more than the ₹% available', v_total, p_limit;
  END IF;
  RETURN v_total;
END $$;
REVOKE ALL ON FUNCTION public._settle(uuid, uuid, uuid, uuid, jsonb, numeric, date) FROM PUBLIC, anon, authenticated;

-- Record money received from a customer and clear bills with it.
-- Anything not allocated stays as an advance.
CREATE OR REPLACE FUNCTION public.record_receipt(
  p_customer_id uuid, p_receipt_date date, p_amount numeric,
  p_mode text DEFAULT NULL, p_reference text DEFAULT NULL, p_notes text DEFAULT NULL,
  p_allocations jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_business uuid := _my_customer_business(p_customer_id);
  v_id       uuid;
  v_no       text;
  v_alloc    numeric;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Enter an amount more than ₹0'; END IF;
  IF p_receipt_date IS NULL THEN p_receipt_date := CURRENT_DATE; END IF;
  v_no := _next_doc_no(v_business, 'receipt', p_receipt_date);

  INSERT INTO receipts (business_id, customer_id, receipt_no, receipt_date, amount, mode, reference, notes)
  VALUES (v_business, p_customer_id, v_no, p_receipt_date, round(p_amount, 2),
          NULLIF(p_mode, ''), NULLIF(trim(p_reference), ''), NULLIF(trim(p_notes), ''))
  RETURNING id INTO v_id;

  v_alloc := _settle(v_business, p_customer_id, v_id, NULL, p_allocations, round(p_amount, 2), p_receipt_date);
  RETURN jsonb_build_object('id', v_id, 'receipt_no', v_no, 'allocated', v_alloc, 'advance', round(p_amount, 2) - v_alloc);
END $$;

-- Use a customer's advances and unused credit notes (oldest first) to clear bills.
CREATE OR REPLACE FUNCTION public.apply_customer_credit(p_customer_id uuid, p_allocations jsonb)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_business uuid := _my_customer_business(p_customer_id);
  a          jsonb;
  s          record;
  v_need     numeric(14,2);
  v_take     numeric(14,2);
  v_total    numeric(14,2) := 0;
BEGIN
  FOR a IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) LOOP
    v_need := round((a->>'amount')::numeric, 2);
    CONTINUE WHEN v_need IS NULL OR v_need <= 0;
    FOR s IN
      SELECT source_type, source_id, unused FROM v_customer_unused_credit
       WHERE customer_id = p_customer_id ORDER BY doc_date, source_id
    LOOP
      EXIT WHEN v_need <= 0;
      v_take := LEAST(v_need, s.unused);
      PERFORM _settle(v_business, p_customer_id,
        CASE WHEN s.source_type = 'receipt' THEN s.source_id END,
        CASE WHEN s.source_type <> 'receipt' THEN s.source_id END,
        jsonb_build_array(jsonb_build_object('order_id', a->>'order_id', 'debit_note_id', a->>'debit_note_id', 'amount', v_take)),
        NULL, CURRENT_DATE);
      v_need  := v_need - v_take;
      v_total := v_total + v_take;
    END LOOP;
    IF v_need > 0.004 THEN RAISE EXCEPTION 'Not enough advance or credit to cover this'; END IF;
  END LOOP;
  RETURN v_total;
END $$;

-- Cancel a receipt (owner/admin). Its bills reopen; the receipt stays on record.
CREATE OR REPLACE FUNCTION public.cancel_receipt(p_receipt_id uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_business_admin() THEN RAISE EXCEPTION 'Only an owner or admin can cancel a receipt'; END IF;
  IF NOT EXISTS (SELECT 1 FROM receipts WHERE id = p_receipt_id AND business_id = get_my_business_id() AND status = 'Active') THEN
    RAISE EXCEPTION 'Receipt not found or already cancelled';
  END IF;
  DELETE FROM payments WHERE receipt_id = p_receipt_id;
  UPDATE receipts SET status = 'Cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
         cancel_reason = NULLIF(trim(p_reason), '')
   WHERE id = p_receipt_id;
END $$;

-- Create a credit or debit note. A credit note can clear bills right away
-- (p_allocations); what's left stays as credit for later.
CREATE OR REPLACE FUNCTION public.create_customer_note(
  p_customer_id uuid, p_note_type text, p_note_date date, p_reason text,
  p_taxable_amount numeric, p_gst_pct numeric DEFAULT 0,
  p_order_id uuid DEFAULT NULL, p_notes text DEFAULT NULL,
  p_allocations jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_business uuid := _my_customer_business(p_customer_id);
  v_gst      numeric(14,2);
  v_amount   numeric(14,2);
  v_id       uuid;
  v_no       text;
  v_alloc    numeric := 0;
BEGIN
  IF p_note_type NOT IN ('credit', 'debit') THEN RAISE EXCEPTION 'Note type must be credit or debit'; END IF;
  IF p_taxable_amount IS NULL OR p_taxable_amount <= 0 THEN RAISE EXCEPTION 'Enter an amount more than ₹0'; END IF;
  IF COALESCE(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'Choose a reason'; END IF;
  IF p_order_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM orders WHERE id = p_order_id AND customer_id = p_customer_id) THEN
    RAISE EXCEPTION 'That bill belongs to another customer';
  END IF;
  IF p_note_date IS NULL THEN p_note_date := CURRENT_DATE; END IF;

  v_gst    := round(p_taxable_amount * COALESCE(p_gst_pct, 0) / 100, 2);
  v_amount := round(p_taxable_amount, 2) + v_gst;
  v_no     := _next_doc_no(v_business, CASE WHEN p_note_type = 'credit' THEN 'credit_note' ELSE 'debit_note' END, p_note_date);

  INSERT INTO customer_notes (business_id, customer_id, note_type, note_no, note_date, order_id, reason,
                              taxable_amount, gst_pct, gst_amount, amount, notes)
  VALUES (v_business, p_customer_id, p_note_type, v_no, p_note_date, p_order_id, trim(p_reason),
          round(p_taxable_amount, 2), COALESCE(p_gst_pct, 0), v_gst, v_amount, NULLIF(trim(p_notes), ''))
  RETURNING id INTO v_id;

  IF p_note_type = 'credit' THEN
    v_alloc := _settle(v_business, p_customer_id, NULL, v_id, p_allocations, v_amount, p_note_date);
  END IF;
  RETURN jsonb_build_object('id', v_id, 'note_no', v_no, 'amount', v_amount, 'allocated', v_alloc);
END $$;

-- Cancel a note (owner/admin). Bills it cleared reopen; money that cleared
-- a debit note goes back to being an advance.
CREATE OR REPLACE FUNCTION public.cancel_customer_note(p_note_id uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_business_admin() THEN RAISE EXCEPTION 'Only an owner or admin can cancel a note'; END IF;
  IF NOT EXISTS (SELECT 1 FROM customer_notes WHERE id = p_note_id AND business_id = get_my_business_id()
                 AND status = 'Active' AND NOT is_opening) THEN
    RAISE EXCEPTION 'Note not found or already cancelled';
  END IF;
  DELETE FROM payments WHERE credit_note_id = p_note_id OR debit_note_id = p_note_id;
  UPDATE customer_notes SET status = 'Cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
         cancel_reason = NULLIF(trim(p_reason), '')
   WHERE id = p_note_id;
END $$;

-- Set what a customer owed (positive) or had in advance (negative) when you
-- started using MedFlow. 0 removes it. Can't go below what's already settled.
CREATE OR REPLACE FUNCTION public.set_opening_balance(p_customer_id uuid, p_amount numeric, p_as_of date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_business uuid := _my_customer_business(p_customer_id);
  v_old      customer_notes%ROWTYPE;
  v_used     numeric := 0;
  v_type     text := CASE WHEN p_amount < 0 THEN 'credit' ELSE 'debit' END;
  v_amt      numeric(14,2) := abs(round(COALESCE(p_amount, 0), 2));
BEGIN
  IF NOT is_business_admin() THEN RAISE EXCEPTION 'Only an owner or admin can change an opening balance'; END IF;
  SELECT * INTO v_old FROM customer_notes
   WHERE customer_id = p_customer_id AND is_opening AND status = 'Active' FOR UPDATE;

  IF FOUND THEN
    SELECT COALESCE(SUM(amount), 0) INTO v_used FROM payments
     WHERE debit_note_id = v_old.id OR credit_note_id = v_old.id;
    IF v_used > 0 AND (v_type <> v_old.note_type OR v_amt < v_used) THEN
      RAISE EXCEPTION '₹% of the opening balance is already settled. Enter at least that amount.', v_used;
    END IF;
    IF v_amt = 0 THEN
      UPDATE customer_notes SET status = 'Cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
             cancel_reason = 'Opening balance removed' WHERE id = v_old.id;
    ELSE
      UPDATE customer_notes SET note_type = v_type, taxable_amount = v_amt, amount = v_amt,
             note_date = COALESCE(p_as_of, note_date) WHERE id = v_old.id;
    END IF;
  ELSIF v_amt > 0 THEN
    INSERT INTO customer_notes (business_id, customer_id, note_type, is_opening, note_no, note_date, reason,
                                taxable_amount, amount)
    VALUES (v_business, p_customer_id, v_type, true, 'OPENING', COALESCE(p_as_of, CURRENT_DATE),
            'Opening balance', v_amt, v_amt);
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.record_receipt(uuid, date, numeric, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_customer_credit(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_receipt(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_customer_note(uuid, text, date, text, numeric, numeric, uuid, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_customer_note(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_opening_balance(uuid, numeric, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_receipt(uuid, date, numeric, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_customer_credit(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_receipt(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_note(uuid, text, date, text, numeric, numeric, uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_customer_note(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_opening_balance(uuid, numeric, date) TO authenticated;

-- Live updates for the new tables (ignore if already added).
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.receipts;
EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.customer_notes;
EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;

COMMIT;
