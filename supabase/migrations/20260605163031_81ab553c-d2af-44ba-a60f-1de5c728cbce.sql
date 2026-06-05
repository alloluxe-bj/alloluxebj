
-- Final adjustments migration
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS second_item jsonb,
  ADD COLUMN IF NOT EXISTS walk_in boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_by_role text,
  ADD COLUMN IF NOT EXISTS created_by_name text;

CREATE INDEX IF NOT EXISTS idx_sales_status_active ON public.sales(status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_sales_client_phone ON public.sales(client_phone);
CREATE INDEX IF NOT EXISTS idx_sales_assigned_to ON public.sales(assigned_to);

-- Auto-progress scheduled sales whose date is reached.
CREATE OR REPLACE FUNCTION public.auto_progress_scheduled_sales()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected integer;
BEGIN
  UPDATE public.sales
    SET status = 'en_cours'
    WHERE status = 'programmee'
      AND deleted_at IS NULL
      AND scheduled_delivery_date IS NOT NULL
      AND scheduled_delivery_date <= CURRENT_DATE;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

-- pg_cron schedule (every 15 min). Wrapped in DO so it's idempotent.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('auto-progress-scheduled-sales')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'auto-progress-scheduled-sales');
    PERFORM cron.schedule(
      'auto-progress-scheduled-sales',
      '*/15 * * * *',
      $cron$ SELECT public.auto_progress_scheduled_sales(); $cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- pg_cron not available in this environment; skip silently.
  NULL;
END $$;
