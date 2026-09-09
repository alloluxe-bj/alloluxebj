CREATE OR REPLACE FUNCTION public.tg_sales_set_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE d text; n int; cand text; i int := 0;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.sale_number IS NOT NULL THEN
      NEW.sale_number := OLD.sale_number;
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.sale_number IS NOT NULL AND NEW.sale_number <> '' AND TG_OP = 'UPDATE' THEN
    RETURN NEW;
  END IF;

  d := to_char(coalesce(NEW.sale_date, current_date), 'YYYYMMDD');
  PERFORM pg_advisory_xact_lock(hashtext('sale_number_' || d));

  SELECT coalesce(max(substring(sale_number from 13)::int), 0) + 1 INTO n
    FROM public.sales
   WHERE sale_number LIKE 'AL-' || d || '-%'
     AND substring(sale_number from 13) ~ '^[0-9]+$';

  IF n IS NULL OR n < 1 THEN n := 1; END IF;

  LOOP
    cand := 'AL-' || d || '-' || lpad(n::text, 4, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.sales WHERE sale_number = cand);
    n := n + 1;
    i := i + 1;
    IF i > 10000 THEN
      cand := 'AL-' || d || '-' || lpad(n::text, 4, '0') || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 4);
      EXIT;
    END IF;
  END LOOP;

  NEW.sale_number := cand;
  RETURN NEW;
END;
$function$;