
-- 1) sale_date (date métier)
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS sale_date date;
UPDATE public.sales SET sale_date = (created_at AT TIME ZONE 'UTC')::date WHERE sale_date IS NULL;
ALTER TABLE public.sales
  ALTER COLUMN sale_date SET NOT NULL,
  ALTER COLUMN sale_date SET DEFAULT current_date;
CREATE INDEX IF NOT EXISTS idx_sales_sale_date ON public.sales(sale_date);

-- 2) is_sensitive sur dépenses (coffre-fort)
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS is_sensitive boolean NOT NULL DEFAULT false;

-- 3) Suppression définitive par utilisateur : on retire l'auto-unhide
DROP TRIGGER IF EXISTS unhide_conversation_on_message ON public.messages;
