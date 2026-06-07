
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS tv_model text NULL,
  ADD COLUMN IF NOT EXISTS third_item jsonb NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_tv_model_check') THEN
    ALTER TABLE public.sales
      ADD CONSTRAINT sales_tv_model_check
      CHECK (tv_model IS NULL OR tv_model IN ('LED','SMART'));
  END IF;
END $$;

ALTER TABLE public.custom_articles
  ADD COLUMN IF NOT EXISTS category text NULL,
  ADD COLUMN IF NOT EXISTS quantity integer NULL;

CREATE TABLE IF NOT EXISTS public.forecasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('expense','income')),
  label text NOT NULL,
  amount numeric NOT NULL CHECK (amount >= 0),
  date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected')),
  created_by uuid NULL,
  confirmed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.forecasts TO authenticated;
GRANT ALL ON public.forecasts TO service_role;
ALTER TABLE public.forecasts ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='forecasts' AND policyname='Admin manages forecasts') THEN
    CREATE POLICY "Admin manages forecasts" ON public.forecasts
      FOR ALL TO authenticated
      USING (public.has_role(auth.uid(), 'admin'))
      WITH CHECK (public.has_role(auth.uid(), 'admin'));
  END IF;
END $$;

-- FK fixes
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_id_fkey;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id)
  REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_user_id_fkey;
ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id)
  REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.sales ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE public.sales DROP CONSTRAINT IF EXISTS sales_created_by_fkey;
ALTER TABLE public.sales
  ADD CONSTRAINT sales_created_by_fkey FOREIGN KEY (created_by)
  REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.sales DROP CONSTRAINT IF EXISTS sales_delivered_by_fkey;
ALTER TABLE public.sales
  ADD CONSTRAINT sales_delivered_by_fkey FOREIGN KEY (delivered_by)
  REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.expenses ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE public.expenses DROP CONSTRAINT IF EXISTS expenses_created_by_fkey;
ALTER TABLE public.expenses
  ADD CONSTRAINT expenses_created_by_fkey FOREIGN KEY (created_by)
  REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.other_income ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE public.other_income DROP CONSTRAINT IF EXISTS other_income_created_by_fkey;
ALTER TABLE public.other_income
  ADD CONSTRAINT other_income_created_by_fkey FOREIGN KEY (created_by)
  REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.custom_articles ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE public.custom_articles DROP CONSTRAINT IF EXISTS custom_articles_created_by_fkey;
ALTER TABLE public.custom_articles
  ADD CONSTRAINT custom_articles_created_by_fkey FOREIGN KEY (created_by)
  REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.history DROP CONSTRAINT IF EXISTS history_user_id_fkey;
ALTER TABLE public.history
  ADD CONSTRAINT history_user_id_fkey FOREIGN KEY (user_id)
  REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.forecasts DROP CONSTRAINT IF EXISTS forecasts_created_by_fkey;
ALTER TABLE public.forecasts
  ADD CONSTRAINT forecasts_created_by_fkey FOREIGN KEY (created_by)
  REFERENCES auth.users(id) ON DELETE SET NULL;
