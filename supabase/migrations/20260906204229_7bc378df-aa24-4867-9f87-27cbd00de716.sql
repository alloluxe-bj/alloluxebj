-- 1) Nouvelles colonnes (compatibles avec les anciennes ventes : NULL autorisé)
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS comment text,
  ADD COLUMN IF NOT EXISTS picked_up_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamp with time zone;

-- 2) Horodatage serveur de l'annulation (jamais saisi manuellement)
CREATE OR REPLACE FUNCTION public.tg_sales_track_cancellation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'annule' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'annule') THEN
    NEW.cancelled_at = now();
  ELSIF NEW.status <> 'annule' THEN
    NEW.cancelled_at = NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sales_track_cancellation ON public.sales;
CREATE TRIGGER trg_sales_track_cancellation
  BEFORE INSERT OR UPDATE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.tg_sales_track_cancellation();

-- Rattrapage : ventes déjà annulées sans horodatage
UPDATE public.sales SET cancelled_at = now()
  WHERE status = 'annule' AND cancelled_at IS NULL;

-- 3) Suppression définitive des ventes annulées après 24 h (côté serveur)
CREATE OR REPLACE FUNCTION public.purge_cancelled_sales()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected integer;
BEGIN
  DELETE FROM public.sales
    WHERE status = 'annule'
      AND cancelled_at IS NOT NULL
      AND cancelled_at <= now() - interval '24 hours';
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_cancelled_sales() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_cancelled_sales() TO service_role;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;

DO $$
BEGIN
  PERFORM cron.unschedule('purge-cancelled-sales');
EXCEPTION WHEN OTHERS THEN NULL;
END;
$$;

SELECT cron.schedule(
  'purge-cancelled-sales',
  '5 * * * *',
  $$SELECT public.purge_cancelled_sales();$$
);

-- 4) Droits du Superviseur (opérationnel, jamais administrateur)
DROP POLICY IF EXISTS "Supervisors read operational sales" ON public.sales;
CREATE POLICY "Supervisors read operational sales"
  ON public.sales FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'supervisor'));

DROP POLICY IF EXISTS "Supervisors update operational sales" ON public.sales;
CREATE POLICY "Supervisors update operational sales"
  ON public.sales FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'supervisor'))
  WITH CHECK (public.has_role(auth.uid(), 'supervisor'));