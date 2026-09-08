ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS sale_number text;

-- Backfill des ventes existantes (numérotation par date métier)
WITH numbered AS (
  SELECT id,
         'AL-' || to_char(coalesce(sale_date, created_at::date), 'YYYYMMDD') || '-' ||
         lpad(row_number() OVER (
           PARTITION BY coalesce(sale_date, created_at::date)
           ORDER BY created_at, id
         )::text, 4, '0') AS num
  FROM public.sales
  WHERE sale_number IS NULL
)
UPDATE public.sales s SET sale_number = n.num FROM numbered n WHERE s.id = n.id;

CREATE UNIQUE INDEX IF NOT EXISTS sales_sale_number_key ON public.sales (sale_number);

CREATE OR REPLACE FUNCTION public.tg_sales_set_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE d text; n int; cand text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.sale_number IS NOT NULL THEN
      NEW.sale_number := OLD.sale_number;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.sale_number IS NOT NULL AND NEW.sale_number <> '' THEN
    RETURN NEW;
  END IF;

  d := to_char(coalesce(NEW.sale_date, current_date), 'YYYYMMDD');
  PERFORM pg_advisory_xact_lock(hashtext('sale_number_' || d));
  SELECT coalesce(max(substring(sale_number from 13)::int), 0) + 1 INTO n
    FROM public.sales
   WHERE sale_number LIKE 'AL-' || d || '-%'
     AND substring(sale_number from 13) ~ '^[0-9]+$';
  cand := 'AL-' || d || '-' || lpad(n::text, 4, '0');
  NEW.sale_number := cand;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sales_set_number ON public.sales;
CREATE TRIGGER trg_sales_set_number
BEFORE INSERT OR UPDATE ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.tg_sales_set_number();