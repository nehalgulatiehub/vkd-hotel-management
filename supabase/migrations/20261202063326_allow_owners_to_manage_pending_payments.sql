BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_admin_payment_edits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
  actor_id uuid := auth.uid();
BEGIN
  IF auth.role() = 'service_role'
     OR (actor_id IS NULL AND session_user IN ('postgres', 'supabase_admin'))
     OR public.has_role(actor_id, 'admin'::public.app_role)
  THEN
    RETURN NEW;
  END IF;

  IF (NEW.approval_status, NEW.approved_by, NEW.approved_at)
       IS DISTINCT FROM (OLD.approval_status, OLD.approved_by, OLD.approved_at)
  THEN
    IF OLD.approval_status = 'pending'
       AND NEW.approval_status IN ('approved', 'rejected')
       AND NEW.approved_by = actor_id
       AND public.has_role(actor_id, 'account'::public.app_role)
       AND (to_jsonb(NEW) - ARRAY['approval_status', 'approved_by', 'approved_at', 'updated_at'])
         = (to_jsonb(OLD) - ARRAY['approval_status', 'approved_by', 'approved_at', 'updated_at'])
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'You cannot change the approval of this payment' USING ERRCODE = '42501';
  END IF;

  IF OLD.approval_status = 'pending'
     AND OLD.created_by = actor_id
     AND (to_jsonb(NEW) - ARRAY['amount', 'payment_mode', 'payment_date', 'reference_number', 'notes', 'city_id', 'updated_at'])
       = (to_jsonb(OLD) - ARRAY['amount', 'payment_mode', 'payment_date', 'reference_number', 'notes', 'city_id', 'updated_at'])
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Only admins or the creator of a pending payment may edit this payment' USING ERRCODE = '42501';
END;
$$;

DROP POLICY "Only admins may delete payments" ON public.payments;
CREATE POLICY "Admins or creators of pending payments may delete payments"
ON public.payments AS RESTRICTIVE FOR DELETE TO PUBLIC
USING (
  (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
  OR (approval_status = 'pending' AND created_by = (SELECT auth.uid()))
);

COMMIT;
