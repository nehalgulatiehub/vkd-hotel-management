-- Hosted verification: calls the installed guard on a temporary payment table.
-- No production payment, booking, balance, or approval is updated by this test.
BEGIN;
CREATE TEMP TABLE payment_permission_probe (LIKE public.payments INCLUDING DEFAULTS);
GRANT ALL ON payment_permission_probe TO authenticated;
ALTER TABLE payment_permission_probe ENABLE ROW LEVEL SECURITY;
CREATE POLICY probe_existing_staff_access ON payment_permission_probe
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY probe_admin_delete ON payment_permission_probe AS RESTRICTIVE
  FOR DELETE TO PUBLIC USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE TRIGGER probe_guard BEFORE UPDATE OR DELETE ON payment_permission_probe
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_payment_edits();

DO $$
DECLARE admin_id uuid;
BEGIN
  SELECT user_id INTO admin_id FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  IF admin_id IS NULL THEN RAISE EXCEPTION 'No administrator available to verify permissions'; END IF;
  PERFORM set_config('vkd.acl_test_admin', admin_id::text, true);
END;
$$;
INSERT INTO payment_permission_probe(id, amount, payment_mode, payment_date, approval_status)
VALUES ('00000000-0000-0000-0000-000000000099', 15225, 'upi', CURRENT_DATE, 'pending');

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  probe_id uuid := '00000000-0000-0000-0000-000000000099';
  non_admin uuid := '00000000-0000-0000-0000-000000000098';
  admin_id text := current_setting('vkd.acl_test_admin');
  affected integer;
  change_sql text;
BEGIN
  IF public.has_role(non_admin, 'admin'::public.app_role) THEN RAISE EXCEPTION 'Probe user unexpectedly has admin role'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', non_admin, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', non_admin::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  IF NOT EXISTS (SELECT 1 FROM payment_permission_probe WHERE id = probe_id) THEN RAISE EXCEPTION 'Payment viewing failed'; END IF;
  BEGIN
    UPDATE payment_permission_probe SET amount = 1 WHERE id = probe_id;
    RAISE EXCEPTION 'Non-admin payment edit unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE '%Only administrators%' THEN RAISE; END IF;
  END;
  DELETE FROM payment_permission_probe WHERE id = probe_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'Non-admin payment deletion unexpectedly succeeded'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', admin_id, true);
  UPDATE payment_permission_probe SET amount = 11500 WHERE id = probe_id;
  IF (SELECT amount FROM payment_permission_probe WHERE id = probe_id) <> 11500 THEN RAISE EXCEPTION 'Admin pending-payment edit failed'; END IF;
  UPDATE payment_permission_probe SET approval_status = 'approved' WHERE id = probe_id;
  FOREACH change_sql IN ARRAY ARRAY[
    'amount = 1', 'payment_mode = ''cash''', 'notes = ''changed''',
    'amount = 1, approval_status = ''pending'''
  ] LOOP
    BEGIN
      EXECUTE 'UPDATE payment_permission_probe SET ' || change_sql || ' WHERE id = $1' USING probe_id;
      RAISE EXCEPTION 'Approved payment edit unexpectedly succeeded';
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE '%Approved payments are locked%' THEN RAISE; END IF;
    END;
  END LOOP;
  BEGIN
    DELETE FROM payment_permission_probe WHERE id = probe_id;
    RAISE EXCEPTION 'Approved payment deletion unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE '%Approved payments are locked%' THEN RAISE; END IF;
  END;
  UPDATE payment_permission_probe SET approval_status = 'pending' WHERE id = probe_id;
  UPDATE payment_permission_probe SET amount = 12000 WHERE id = probe_id;
  DELETE FROM payment_permission_probe WHERE id = probe_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN RAISE EXCEPTION 'Admin pending-payment deletion failed'; END IF;
END;
$$;
ROLLBACK;
SELECT json_build_object('result', 'passed', 'live_records_changed', false,
  'verified', ARRAY['payment viewing', 'non-admin edit denied', 'non-admin delete denied',
    'admin pending edit allowed', 'approved amount/mode/notes locked',
    'combined unapproval/edit denied', 'approved delete denied', 'explicit return to pending']) AS verification;
