ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS extra_items jsonb,
  ADD COLUMN IF NOT EXISTS total_profit numeric NOT NULL DEFAULT 0;