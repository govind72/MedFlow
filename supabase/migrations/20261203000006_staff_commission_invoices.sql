-- ============================================================================
-- MedFlow: MR/staff commission and GST invoices with medicine lines
-- ============================================================================
-- Run after 20261203000005_accounts_ledger.sql. Safe to re-run.
--
-- 1. Staff / MRs with a default commission %       (staff)
-- 2. Each customer can have an assigned MR (and its own commission %);
--    each order remembers the MR who held the customer when it was billed.
-- 3. Commission is earned on money collected: every receipt amount cleared
--    against a bill of that MR's order. Credit notes don't earn commission.
--    v_commission_lines lists it; commission_payouts marks a month paid.
-- 4. GST invoices: order lines get HSN, batch, expiry, free qty, GST %;
--    orders get taxable value, GST, round off, inter-state flag.
--    create_invoice() saves an invoice and its lines in one go and numbers
--    it INV/26-27/0001 when no bill number is typed.
-- 5. Views for the sales register and HSN summary.
--
-- Nothing is deleted. Orders without lines keep working as before.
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


-- ── 4. GST invoices ─────────────────────────────────────────────────────────

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS hsn_code       text,
  ADD COLUMN IF NOT EXISTS pack_size      text,
  ADD COLUMN IF NOT EXISTS batch_no       text,
  ADD COLUMN IF NOT EXISTS expiry_date    date,
  ADD COLUMN IF NOT EXISTS free_qty       integer NOT NULL DEFAULT 0 CHECK (free_qty >= 0),
  ADD COLUMN IF NOT EXISTS gst_pct        numeric(5,2) NOT NULL DEFAULT 0 CHECK (gst_pct >= 0 AND gst_pct <= 28),
  ADD COLUMN IF NOT EXISTS taxable_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS gst_amount     numeric(14,2),
  ADD COLUMN IF NOT EXISTS sort_order     integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS order_items_order_idx ON public.order_items (order_id);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS has_items      boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS taxable_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS gst_amount     numeric(14,2),
  ADD COLUMN IF NOT EXISTS round_off      numeric(8,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_interstate  boolean NOT NULL DEFAULT false;

-- Invoices get their own number series.
ALTER TABLE public.document_series DROP CONSTRAINT IF EXISTS document_series_doc_type_check;
ALTER TABLE public.document_series ADD CONSTRAINT document_series_doc_type_check
  CHECK (doc_type IN ('receipt', 'credit_note', 'debit_note', 'invoice'));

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
  v_prefix := COALESCE(v_prefix, CASE p_type WHEN 'receipt' THEN 'RCT' WHEN 'credit_note' THEN 'CN'
                                             WHEN 'invoice' THEN 'INV' ELSE 'DN' END);
  INSERT INTO document_series (business_id, doc_type, fy, prefix, next_no)
  VALUES (p_business, p_type, v_fy, v_prefix, 1)
  ON CONFLICT (business_id, doc_type, fy) DO NOTHING;
  UPDATE document_series SET next_no = next_no + 1, updated_at = now()
   WHERE business_id = p_business AND doc_type = p_type AND fy = v_fy
   RETURNING next_no - 1, prefix INTO v_no, v_prefix;
  RETURN v_prefix || '/' || v_fy || '/' || lpad(v_no::text, 4, '0');
END $$;
REVOKE ALL ON FUNCTION public._next_doc_no(uuid, text, date) FROM PUBLIC, anon, authenticated;

-- True when the customer is in another state than the business (IGST).
-- Uses the GSTIN state codes when both have one, else the state names.
CREATE OR REPLACE FUNCTION public._is_interstate(p_business uuid, p_customer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN b.gst_number ~ '^[0-9]{2}' AND c.gst_number ~ '^[0-9]{2}' THEN left(b.gst_number, 2) <> left(c.gst_number, 2)
    WHEN COALESCE(trim(b.state), '') <> '' AND COALESCE(trim(c.state), '') <> '' THEN lower(trim(b.state)) <> lower(trim(c.state))
    ELSE false END
  FROM businesses b, customers c WHERE b.id = p_business AND c.id = p_customer
$$;
REVOKE ALL ON FUNCTION public._is_interstate(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Save a GST invoice with its medicine lines. All or nothing.
-- p_items: [{"product_id","quantity","free_qty","rate","discount_pct","gst_pct","batch_no","expiry_date"}]
CREATE OR REPLACE FUNCTION public.create_invoice(
  p_customer_id uuid, p_invoice_date date, p_bill_number text, p_items jsonb,
  p_logistics_company_id uuid DEFAULT NULL, p_logistics_service_id uuid DEFAULT NULL,
  p_courier_details text DEFAULT NULL, p_order_form_received boolean DEFAULT false,
  p_signed_bill_received boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_business uuid := _my_customer_business(p_customer_id);
  v_inter    boolean := _is_interstate(v_business, p_customer_id);
  v_order    uuid;
  v_bill     text := NULLIF(trim(p_bill_number), '');
  it         jsonb;
  pr         products%ROWTYPE;
  v_qty      integer;
  v_free     integer;
  v_rate     numeric;
  v_disc     numeric;
  v_gstp     numeric;
  v_taxable  numeric(14,2);
  v_gst      numeric(14,2);
  t_taxable  numeric(14,2) := 0;
  t_gst      numeric(14,2) := 0;
  v_grand    numeric(14,2);
  v_total    numeric(14,2);
  n          integer := 0;
BEGIN
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Add at least one medicine to the invoice';
  END IF;
  IF p_invoice_date IS NULL THEN p_invoice_date := CURRENT_DATE; END IF;
  IF v_bill IS NULL THEN v_bill := _next_doc_no(v_business, 'invoice', p_invoice_date); END IF;

  INSERT INTO orders (business_id, customer_id, bill_number, order_date, logistics_company_id, logistics_service_id,
                      courier_details, total_amount, order_form_received, signed_bill_received,
                      payment_status, order_status, created_by, has_items, is_interstate)
  VALUES (v_business, p_customer_id, v_bill, p_invoice_date, p_logistics_company_id, p_logistics_service_id,
          NULLIF(trim(p_courier_details), ''), 0, COALESCE(p_order_form_received, false), COALESCE(p_signed_bill_received, false),
          'Unpaid', 'Pending', auth.uid(), true, v_inter)
  RETURNING id INTO v_order;

  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO pr FROM products WHERE id = NULLIF(it->>'product_id', '')::uuid AND business_id = v_business;
    IF NOT FOUND THEN RAISE EXCEPTION 'A medicine on the invoice was not found'; END IF;
    v_qty  := COALESCE((it->>'quantity')::integer, 0);
    v_free := COALESCE(NULLIF(it->>'free_qty', '')::integer, 0);
    v_rate := COALESCE(NULLIF(it->>'rate', '')::numeric, pr.selling_price);
    v_disc := COALESCE(NULLIF(it->>'discount_pct', '')::numeric, 0);
    v_gstp := COALESCE(NULLIF(it->>'gst_pct', '')::numeric, pr.gst_pct, 0);
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Quantity for % must be at least 1', pr.product_name; END IF;
    IF v_free < 0 OR v_rate < 0 OR v_disc < 0 OR v_disc > 100 OR v_gstp < 0 OR v_gstp > 28 THEN
      RAISE EXCEPTION 'Check the rate, discount and GST for %', pr.product_name;
    END IF;
    v_taxable := round(v_qty * v_rate * (1 - v_disc / 100), 2);
    v_gst     := round(v_taxable * v_gstp / 100, 2);
    n := n + 1;
    INSERT INTO order_items (order_id, business_id, product_id, product_name, salt, quantity, unit_price, mrp, discount_pct,
                             hsn_code, pack_size, batch_no, expiry_date, free_qty, gst_pct, taxable_amount, gst_amount, sort_order)
    VALUES (v_order, v_business, pr.id, pr.product_name, COALESCE(pr.salt, ''), v_qty, round(v_rate, 2), COALESCE(pr.mrp, 0), v_disc,
            pr.hsn_code, pr.pack_size, NULLIF(trim(it->>'batch_no'), ''), NULLIF(it->>'expiry_date', '')::date, v_free, v_gstp,
            v_taxable, v_gst, n);
    t_taxable := t_taxable + v_taxable;
    t_gst     := t_gst + v_gst;
  END LOOP;

  v_grand := t_taxable + t_gst;
  v_total := round(v_grand);
  IF v_total <= 0 THEN RAISE EXCEPTION 'The invoice total must be more than ₹0'; END IF;
  UPDATE orders SET total_amount = v_total, taxable_amount = t_taxable, gst_amount = t_gst, round_off = v_total - v_grand
   WHERE id = v_order;

  RETURN jsonb_build_object('id', v_order, 'bill_number', v_bill, 'total', v_total);
END $$;
REVOKE ALL ON FUNCTION public.create_invoice(uuid, date, text, jsonb, uuid, uuid, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invoice(uuid, date, text, jsonb, uuid, uuid, text, boolean, boolean) TO authenticated;


-- ── 5. Sales register views ─────────────────────────────────────────────────

-- One row per bill. Bills without lines count their total as taxable value
-- with GST unknown (has_items = false), so the register still adds up.
CREATE OR REPLACE VIEW public.v_sales_register WITH (security_invoker = true) AS
SELECT o.business_id, o.id AS order_id, o.bill_number, o.order_date, o.has_items, o.is_interstate,
       c.id AS customer_id, c.business_name AS customer_name, c.gst_number AS customer_gstin, c.state AS customer_state,
       s.name AS staff_name,
       COALESCE(o.taxable_amount, o.total_amount) AS taxable_amount,
       CASE WHEN o.is_interstate THEN 0 ELSE round(COALESCE(o.gst_amount, 0) / 2, 2) END AS cgst,
       CASE WHEN o.is_interstate THEN 0 ELSE COALESCE(o.gst_amount, 0) - round(COALESCE(o.gst_amount, 0) / 2, 2) END AS sgst,
       CASE WHEN o.is_interstate THEN COALESCE(o.gst_amount, 0) ELSE 0 END AS igst,
       COALESCE(o.gst_amount, 0) AS gst_amount,
       o.round_off, o.total_amount
  FROM orders o
  JOIN customers c ON c.id = o.customer_id
  LEFT JOIN staff s ON s.id = o.staff_id;

-- Lines with their bill date, for the HSN summary.
CREATE OR REPLACE VIEW public.v_sales_items WITH (security_invoker = true) AS
SELECT i.business_id, i.order_id, o.order_date, o.bill_number, o.is_interstate,
       i.product_id, i.product_name, i.hsn_code, i.gst_pct, i.quantity, i.free_qty,
       COALESCE(i.taxable_amount, i.line_total) AS taxable_amount, COALESCE(i.gst_amount, 0) AS gst_amount
  FROM order_items i
  JOIN orders o ON o.id = i.order_id;

-- The order list also shows whether a bill has lines, and its MR.
CREATE OR REPLACE VIEW public.v_order_management WITH (security_invoker = true) AS
 SELECT o.id AS order_id, o.business_id, o.bill_number, o.order_date, o.order_status, o.payment_status,
    o.total_amount, o.amount_received,
    (o.total_amount - o.amount_received - o.amount_credited) AS balance_due,
    o.order_form_received, o.signed_bill_received, o.delivered, o.bill_cleared, o.completed_at, o.created_at,
    c.id AS customer_id, c.business_name AS customer_name, c.city AS customer_city, c.state AS customer_state,
    c.customer_type, lc.name AS logistics_company_name, o.courier_details,
    (o.order_form_received AND o.signed_bill_received AND o.delivered AND o.bill_cleared AND o.payment_status = 'Paid') AS is_completable,
    o.has_items, o.staff_id
   FROM orders o
   JOIN customers c ON c.id = o.customer_id
   LEFT JOIN logistics_companies lc ON lc.id = o.logistics_company_id
  ORDER BY o.order_date DESC, o.created_at DESC;

COMMIT;
