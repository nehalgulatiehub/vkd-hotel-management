-- Hosted verification: calls the installed guard on a temporary payment table.
-- No production payment, booking, balance, or approval is updated by this test.
BEGIN;
CREATE TEMP TABLE payment_permission_probe (LIKE public.payments INCLUDING DEFAULTS);
GRANT ALL ON payment_permission_probe TO authenticated;
ALTER TABLE payment_permission_probe ENABLE ROW LEVEL SECURITY;
CREATE POLICY probe_existing_staff_access ON payment_permission_probe
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
DO $$
DECLARE delete_predicate text;
BEGIN
  SELECT qual INTO STRICT delete_predicate FROM pg_catalog.pg_policies
  WHERE schemaname = 'public' AND tablename = 'payments'
    AND policyname = 'Admins or creators of pending payments may delete payments'
    AND permissive = 'RESTRICTIVE' AND cmd = 'DELETE';
  EXECUTE 'CREATE POLICY probe_payment_delete ON payment_permission_probe AS RESTRICTIVE FOR DELETE TO PUBLIC USING (' || delete_predicate || ')';
END;
$$;
CREATE TRIGGER probe_guard BEFORE UPDATE ON payment_permission_probe
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_payment_edits();

DO $$
DECLARE admin_id uuid;
BEGIN
  SELECT user_id INTO admin_id FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  IF admin_id IS NULL THEN RAISE EXCEPTION 'No administrator available to verify permissions'; END IF;
  PERFORM set_config('vkd.acl_test_admin', admin_id::text, true);
END;
$$;
INSERT INTO payment_permission_probe(id, amount, payment_mode, payment_date, approval_status, created_by)
VALUES
  ('00000000-0000-0000-0000-000000000099', 15225, 'upi', CURRENT_DATE, 'pending', '00000000-0000-0000-0000-000000000098'),
  ('00000000-0000-0000-0000-000000000097', 200, 'upi', CURRENT_DATE, 'pending', '00000000-0000-0000-0000-000000000098');

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  probe_id uuid := '00000000-0000-0000-0000-000000000099';
  non_admin uuid := '00000000-0000-0000-0000-000000000098';
  other_user uuid := '00000000-0000-0000-0000-000000000096';
  admin_id text := current_setting('vkd.acl_test_admin');
  affected integer;
  change_sql text;
BEGIN
  IF public.has_role(non_admin, 'admin'::public.app_role) THEN RAISE EXCEPTION 'Probe user unexpectedly has admin role'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', other_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', other_user::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  IF NOT EXISTS (SELECT 1 FROM payment_permission_probe WHERE id = probe_id) THEN RAISE EXCEPTION 'Payment viewing failed'; END IF;
  BEGIN
    UPDATE payment_permission_probe SET amount = 1 WHERE id = probe_id;
    RAISE EXCEPTION 'Non-admin payment edit unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  DELETE FROM payment_permission_probe WHERE id = probe_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'Non-admin payment deletion unexpectedly succeeded'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', non_admin, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', non_admin::text, true);
  UPDATE payment_permission_probe SET amount = 14000 WHERE id = probe_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN RAISE EXCEPTION 'Owner could not edit pending payment'; END IF;
  DELETE FROM payment_permission_probe WHERE id = '00000000-0000-0000-0000-000000000097';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN RAISE EXCEPTION 'Owner could not delete pending payment'; END IF;
  BEGIN
    UPDATE payment_permission_probe SET approval_status = 'approved' WHERE id = probe_id;
    RAISE EXCEPTION 'Owner unexpectedly approved payment';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', admin_id, true);
  UPDATE payment_permission_probe SET approval_status = 'approved' WHERE id = probe_id;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', non_admin, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', non_admin::text, true);
  FOREACH change_sql IN ARRAY ARRAY[
    'amount = 1', 'payment_mode = ''cash''', 'notes = ''changed''',
    'amount = 1, approval_status = ''pending'''
  ] LOOP
    BEGIN
      EXECUTE 'UPDATE payment_permission_probe SET ' || change_sql || ' WHERE id = $1' USING probe_id;
      RAISE EXCEPTION 'Non-admin approved payment edit unexpectedly succeeded';
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;
  END LOOP;
  DELETE FROM payment_permission_probe WHERE id = probe_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'Non-admin approved payment deletion unexpectedly succeeded'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', admin_id, true);
  UPDATE payment_permission_probe SET amount = 11500 WHERE id = probe_id;
  IF NOT EXISTS (SELECT 1 FROM payment_permission_probe WHERE id = probe_id AND amount = 11500 AND approval_status = 'approved') THEN
    RAISE EXCEPTION 'Admin approved-payment edit failed or changed approval status';
  END IF;
  DELETE FROM payment_permission_probe WHERE id = probe_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN RAISE EXCEPTION 'Admin approved-payment deletion failed'; END IF;
END;
$$;
ROLLBACK;
SELECT json_build_object('result', 'passed', 'live_records_changed', false,
  'verified', ARRAY['payment viewing', 'owner can edit and delete pending payments',
    'unowned pending and approved payments protected', 'approval-only transition allowed for admin',
    'admin approved edit preserves approval status', 'admin approved deletion allowed']) AS verification;
