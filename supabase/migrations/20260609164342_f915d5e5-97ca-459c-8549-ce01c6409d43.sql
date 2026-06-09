
-- =============== push_subscriptions ===============
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own push subs" ON public.push_subscriptions;
CREATE POLICY "Users manage own push subs"
ON public.push_subscriptions FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_push_subs_user ON public.push_subscriptions(user_id);

-- =============== sales: issue tracking columns ===============
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS issue_reason text,
  ADD COLUMN IF NOT EXISTS issue_price_announced numeric,
  ADD COLUMN IF NOT EXISTS issue_price_client numeric,
  ADD COLUMN IF NOT EXISTS issue_price_final numeric,
  ADD COLUMN IF NOT EXISTS issue_reported_at timestamptz,
  ADD COLUMN IF NOT EXISTS issue_reported_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_pickup boolean NOT NULL DEFAULT false;

-- Validation trigger for issue_reason (use trigger, not CHECK, for flexibility)
CREATE OR REPLACE FUNCTION public.validate_issue_reason()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.issue_reason IS NOT NULL AND NEW.issue_reason NOT IN (
    'client_not_responding','client_not_seen_message','client_will_reply',
    'waiting_client_signal','price_disagreement'
  ) THEN
    RAISE EXCEPTION 'invalid issue_reason: %', NEW.issue_reason;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_issue_reason ON public.sales;
CREATE TRIGGER trg_validate_issue_reason
BEFORE INSERT OR UPDATE ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.validate_issue_reason();

-- =============== update scheduled-progress cron function ===============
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
    SET status = 'discussion_delivery'
    WHERE status = 'programmee'
      AND deleted_at IS NULL
      AND is_pickup = false
      AND scheduled_delivery_date IS NOT NULL
      AND scheduled_delivery_date <= CURRENT_DATE;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

-- =============== supplier RLS on sales ===============
-- Supplier can SELECT ready_for_pickup and picked_up rows (full visibility on their flow)
DROP POLICY IF EXISTS "Suppliers can read pickup sales" ON public.sales;
CREATE POLICY "Suppliers can read pickup sales"
ON public.sales FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'supplier')
  AND status IN ('ready_for_pickup', 'picked_up')
  AND deleted_at IS NULL
);

-- Supplier can UPDATE ready_for_pickup → picked_up
DROP POLICY IF EXISTS "Suppliers can confirm pickup" ON public.sales;
CREATE POLICY "Suppliers can confirm pickup"
ON public.sales FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'supplier')
  AND status = 'ready_for_pickup'
)
WITH CHECK (
  public.has_role(auth.uid(), 'supplier')
  AND status IN ('ready_for_pickup', 'picked_up')
);
