
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS assistant_name text;

CREATE TABLE IF NOT EXISTS public.assistant_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assistant_id uuid NOT NULL,
  week_start date NOT NULL,
  week_end date NOT NULL,
  profit_total numeric NOT NULL DEFAULT 0,
  gain_brut numeric NOT NULL DEFAULT 0,
  deduction numeric NOT NULL DEFAULT 8000,
  gain_net numeric NOT NULL DEFAULT 0,
  paid_at timestamptz,
  paid_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assistant_id, week_start)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.assistant_payouts TO authenticated;
GRANT ALL ON public.assistant_payouts TO service_role;

ALTER TABLE public.assistant_payouts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage all payouts"
  ON public.assistant_payouts FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Assistants read own payouts"
  ON public.assistant_payouts FOR SELECT TO authenticated
  USING (assistant_id = auth.uid());

CREATE OR REPLACE FUNCTION public.tg_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS trg_assistant_payouts_updated ON public.assistant_payouts;
CREATE TRIGGER trg_assistant_payouts_updated
  BEFORE UPDATE ON public.assistant_payouts
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
