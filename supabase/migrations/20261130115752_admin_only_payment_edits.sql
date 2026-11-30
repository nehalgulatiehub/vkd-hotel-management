-- Content edits (including service allocation and payee) require an admin.
-- Approval-only transitions continue through the existing approval workflow
-- and RLS policies. This trigger grants no additional row access.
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

  IF (to_jsonb(NEW) - ARRAY['approval_status', 'approved_by', 'approved_at', 'updated_at'])
       IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['approval_status', 'approved_by', 'approved_at', 'updated_at'])
  THEN
    RAISE EXCEPTION 'Only administrators may edit payment details'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_admin_payment_edits() FROM PUBLIC;

DROP TRIGGER IF EXISTS enforce_admin_payment_edits ON public.payments;
CREATE TRIGGER enforce_admin_payment_edits
BEFORE UPDATE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_payment_edits();

-- Prevent deleting an existing entry as a workaround for the edit restriction.
-- A restrictive policy also applies when older permissive FOR ALL policies exist.
DROP POLICY IF EXISTS "Only admins may delete payments" ON public.payments;
CREATE POLICY "Only admins may delete payments"
ON public.payments AS RESTRICTIVE FOR DELETE TO PUBLIC
USING ((SELECT public.has_role(auth.uid(), 'admin'::public.app_role)));
