DROP TRIGGER IF EXISTS tg_sales_set_number ON public.sales;
ALTER TABLE public.sales DROP CONSTRAINT IF EXISTS sales_sale_number_key;
DROP INDEX IF EXISTS public.sales_sale_number_key;
DROP INDEX IF EXISTS public.sales_sale_number_unique_idx;