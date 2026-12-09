-- ============================================================================
-- MedFlow: removing customer ledger entries, and locking the ledger
-- ============================================================================
-- Run after 20261205000009_orders_customers_whatsapp.sql. Safe to re-run.
--
-- businesses.ledger_edit_allowed (Settings → Accounts, owners and admins)
--   true  = ledger entries can be removed: receipts and notes are cancelled with
--           a reason, the opening balance can be cleared, a bill can be deleted
--           with its order.
--   false = the ledger is final. The database refuses all of those, whatever
--           screen or tool asks.
-- Starts as true, so nothing that works today stops working.
--
-- Nothing is deleted.
-- ============================================================================

BEGIN;

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS ledger_edit_allowed boolean NOT NULL DEFAULT true;

-- Raises when the given business has locked its ledger.
CREATE OR REPLACE FUNCTION public.assert_ledger_editable(p_business uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM businesses WHERE id = p_business AND NOT ledger_edit_allowed) THEN
    RAISE EXCEPTION 'The ledger is locked. An owner or admin can allow removing entries in Settings, under Accounts.'
      USING ERRCODE = 'check_violation';
  END IF;
END $$;

-- ── Cancel a receipt ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cancel_receipt(p_receipt_id uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_business_admin() THEN RAISE EXCEPTION 'Only an owner or admin can cancel a receipt'; END IF;
  IF NOT EXISTS (SELECT 1 FROM receipts WHERE id = p_receipt_id AND business_id = get_my_business_id() AND status = 'Active') THEN
    RAISE EXCEPTION 'Receipt not found or already cancelled';
  END IF;
  PERFORM assert_ledger_editable(get_my_business_id());
  DELETE FROM payments WHERE receipt_id = p_receipt_id;
  UPDATE receipts SET status = 'Cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
         cancel_reason = NULLIF(trim(p_reason), '')
   WHERE id = p_receipt_id;
END $$;

-- ── Cancel a credit or debit note ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cancel_customer_note(p_note_id uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_business_admin() THEN RAISE EXCEPTION 'Only an owner or admin can cancel a note'; END IF;
  IF NOT EXISTS (SELECT 1 FROM customer_notes WHERE id = p_note_id AND business_id = get_my_business_id()
                 AND status = 'Active' AND NOT is_opening) THEN
    RAISE EXCEPTION 'Note not found or already cancelled';
  END IF;
  PERFORM assert_ledger_editable(get_my_business_id());
  DELETE FROM payments WHERE credit_note_id = p_note_id OR debit_note_id = p_note_id;
  UPDATE customer_notes SET status = 'Cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
         cancel_reason = NULLIF(trim(p_reason), '')
   WHERE id = p_note_id;
END $$;

-- ── Opening balance: changing or clearing one that exists needs an open ledger ──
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
    PERFORM assert_ledger_editable(v_business);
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

-- ── Deleting a bill (order) needs an open ledger ────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_guard_order_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM assert_ledger_editable(OLD.business_id);
  RETURN OLD;
END $$;

DROP TRIGGER IF EXISTS guard_order_delete ON public.orders;
CREATE TRIGGER guard_order_delete BEFORE DELETE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_guard_order_delete();

REVOKE ALL ON FUNCTION public.assert_ledger_editable(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_ledger_editable(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
