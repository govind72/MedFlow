-- ============================================================================
-- MedFlow: WhatsApp order messages, and locking completed orders
-- ============================================================================
-- Run after 20261203000008_product_list.sql. Safe to re-run.
-- One update for this round of changes, so the database is touched once:
--
-- 1. customers.whatsapp_number      a WhatsApp number per customer (empty = use mobile)
-- 2. businesses.whatsapp_number     the business's own WhatsApp number, shown in messages
--    businesses.whatsapp_order_template   the order message, editable in Settings
--                                        (empty = the app's built-in message)
-- 3. orders.whatsapp_sent_at        when the order message was last opened in WhatsApp
-- 4. A completed order is locked: only its MR (staff_id) and the MR's commission
--    can change. Receipts and credit notes still update the payment columns.
--    Changing a bill's MR or commission is for owners and admins, and the MR
--    must belong to the same business.
--
-- Nothing is deleted.
-- ============================================================================

BEGIN;

-- ── 1. Customer WhatsApp number ─────────────────────────────────────────────

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS whatsapp_number text;

ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS customers_whatsapp_number_check;
ALTER TABLE public.customers ADD CONSTRAINT customers_whatsapp_number_check
  CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^\+?[0-9]{10,15}$');


-- ── 2. Business WhatsApp settings ───────────────────────────────────────────

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS whatsapp_number text,
  ADD COLUMN IF NOT EXISTS whatsapp_order_template text;

ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_whatsapp_number_check;
ALTER TABLE public.businesses ADD CONSTRAINT businesses_whatsapp_number_check
  CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^\+?[0-9]{10,15}$');

ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_whatsapp_template_check;
ALTER TABLE public.businesses ADD CONSTRAINT businesses_whatsapp_template_check
  CHECK (whatsapp_order_template IS NULL OR length(whatsapp_order_template) <= 2000);


-- ── 3. When the order message was sent ──────────────────────────────────────

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS whatsapp_sent_at timestamptz;


-- ── 4. Completed orders: only MR and commission can change ──────────────────

CREATE OR REPLACE FUNCTION public.trg_guard_order_edit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- A completed bill keeps its bill, amount, delivery and step details.
  IF OLD.order_status = 'Completed' AND (
       NEW.customer_id          IS DISTINCT FROM OLD.customer_id
    OR NEW.bill_number          IS DISTINCT FROM OLD.bill_number
    OR NEW.order_date           IS DISTINCT FROM OLD.order_date
    OR NEW.total_amount         IS DISTINCT FROM OLD.total_amount
    OR NEW.logistics_company_id IS DISTINCT FROM OLD.logistics_company_id
    OR NEW.logistics_service_id IS DISTINCT FROM OLD.logistics_service_id
    OR NEW.courier_details      IS DISTINCT FROM OLD.courier_details
    OR NEW.order_form_received  IS DISTINCT FROM OLD.order_form_received
    OR NEW.signed_bill_received IS DISTINCT FROM OLD.signed_bill_received
    OR NEW.delivered            IS DISTINCT FROM OLD.delivered
  ) THEN
    RAISE EXCEPTION 'This order is completed. Only its MR and commission can be changed.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.staff_id IS DISTINCT FROM OLD.staff_id
     OR NEW.commission_type IS DISTINCT FROM OLD.commission_type
     OR NEW.commission_value IS DISTINCT FROM OLD.commission_value THEN
    -- Assigning an MR to a customer moves their open bills too (customer_staff
    -- trigger); that runs nested and is already limited to admins.
    IF pg_trigger_depth() = 1 AND auth.uid() IS NOT NULL AND NOT public.is_business_admin() THEN
      RAISE EXCEPTION 'Only owners and admins can change a bill''s MR or commission.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.staff_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM staff WHERE id = NEW.staff_id AND business_id = NEW.business_id
    ) THEN
      RAISE EXCEPTION 'That staff member belongs to another business';
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_order_edit ON public.orders;
CREATE TRIGGER guard_order_edit BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_guard_order_edit();

COMMIT;
