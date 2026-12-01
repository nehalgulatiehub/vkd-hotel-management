-- Admins can correct payment details at any approval status. The existing
-- restrictive DELETE policy continues to limit deletion to admins.
CREATE OR REPLACE FUNCTION public.enforce_admin_payment_edits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
BEGIN
  IF auth.role() = 'service_role'
     OR (auth.uid() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
     OR COALESCE(public.has_role(auth.uid(), 'admin'::public.app_role), false)
  THEN
    RETURN NEW;
  END IF;

  -- Approval-only updates still use the existing approval workflow and RLS.
  IF (to_jsonb(NEW) - ARRAY['approval_status', 'approved_by', 'approved_at', 'updated_at'])
       IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['approval_status', 'approved_by', 'approved_at', 'updated_at'])
  THEN
    RAISE EXCEPTION 'Only administrators may edit payment details' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_admin_payment_edits() FROM PUBLIC;

DROP TRIGGER IF EXISTS enforce_admin_payment_edits ON public.payments;
CREATE TRIGGER enforce_admin_payment_edits
BEFORE UPDATE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_payment_edits();
