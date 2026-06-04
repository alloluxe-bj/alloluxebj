
-- 1. Add assistant role (separate statement so enum value commits before use)
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'assistant';

-- 2. Sales: new columns
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS assistant_id uuid,
  ADD COLUMN IF NOT EXISTS assistant_gain integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS assigned_to uuid,
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS is_unassigned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS items jsonb;

-- 3. other_income table
CREATE TABLE IF NOT EXISTS public.other_income (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  amount integer NOT NULL,
  date date NOT NULL DEFAULT CURRENT_DATE,
  note text,
  created_by uuid NOT NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.other_income TO authenticated;
GRANT ALL ON public.other_income TO service_role;
ALTER TABLE public.other_income ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin manages other_income" ON public.other_income;
CREATE POLICY "Admin manages other_income" ON public.other_income FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 4. custom_articles table
CREATE TABLE IF NOT EXISTS public.custom_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  dimension text NOT NULL,
  supplier_price integer NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(name, dimension)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.custom_articles TO authenticated;
GRANT ALL ON public.custom_articles TO service_role;
ALTER TABLE public.custom_articles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Auth users read custom_articles" ON public.custom_articles;
CREATE POLICY "Auth users read custom_articles" ON public.custom_articles
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admin/assistant insert custom_articles" ON public.custom_articles;
CREATE POLICY "Admin/assistant insert custom_articles" ON public.custom_articles
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.user_roles ur
               WHERE ur.user_id = auth.uid() AND ur.role::text = 'assistant')
  );
DROP POLICY IF EXISTS "Admin delete custom_articles" ON public.custom_articles;
CREATE POLICY "Admin delete custom_articles" ON public.custom_articles
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- 5. Sales policies for assistants and livreur self-assignment
DROP POLICY IF EXISTS "Assistants insert own sales" ON public.sales;
CREATE POLICY "Assistants insert own sales" ON public.sales FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.user_roles ur
            WHERE ur.user_id = auth.uid() AND ur.role::text = 'assistant')
    AND assistant_id = auth.uid()
  );
DROP POLICY IF EXISTS "Assistants read own sales" ON public.sales;
CREATE POLICY "Assistants read own sales" ON public.sales FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.user_roles ur
            WHERE ur.user_id = auth.uid() AND ur.role::text = 'assistant')
    AND assistant_id = auth.uid()
  );
DROP POLICY IF EXISTS "Assistants cancel own sales" ON public.sales;
CREATE POLICY "Assistants cancel own sales" ON public.sales FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.user_roles ur
            WHERE ur.user_id = auth.uid() AND ur.role::text = 'assistant')
    AND assistant_id = auth.uid()
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.user_roles ur
            WHERE ur.user_id = auth.uid() AND ur.role::text = 'assistant')
    AND assistant_id = auth.uid()
  );

DROP POLICY IF EXISTS "Delivery reads unassigned fallback" ON public.sales;
CREATE POLICY "Delivery reads unassigned fallback" ON public.sales FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'delivery')
    AND is_unassigned = true
    AND deleted_at IS NULL
  );
DROP POLICY IF EXISTS "Delivery reads assigned to me" ON public.sales;
CREATE POLICY "Delivery reads assigned to me" ON public.sales FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'delivery')
    AND assigned_to = auth.uid()
    AND deleted_at IS NULL
  );
DROP POLICY IF EXISTS "Delivery claims unassigned" ON public.sales;
CREATE POLICY "Delivery claims unassigned" ON public.sales FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'delivery')
    AND deleted_at IS NULL
    AND (is_unassigned = true OR assigned_to = auth.uid())
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'delivery')
    AND deleted_at IS NULL
  );

-- 6. Enable realtime on sales
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='sales'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.sales';
  END IF;
END$$;
ALTER TABLE public.sales REPLICA IDENTITY FULL;
