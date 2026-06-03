-- Soft delete columns
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_sales_deleted_at ON public.sales(deleted_at);
CREATE INDEX IF NOT EXISTS idx_expenses_deleted_at ON public.expenses(deleted_at);
CREATE INDEX IF NOT EXISTS idx_profiles_deleted_at ON public.profiles(deleted_at);

-- Update delivery RLS to exclude soft-deleted sales
DROP POLICY IF EXISTS "Delivery reads active sales" ON public.sales;
CREATE POLICY "Delivery reads active sales"
ON public.sales FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'delivery'::app_role)
  AND status = ANY (ARRAY['en_cours'::sale_status, 'livre'::sale_status])
  AND deleted_at IS NULL
);

DROP POLICY IF EXISTS "Delivery confirms delivery" ON public.sales;
CREATE POLICY "Delivery confirms delivery"
ON public.sales FOR UPDATE TO authenticated
USING (
  has_role(auth.uid(), 'delivery'::app_role)
  AND status = 'en_cours'::sale_status
  AND deleted_at IS NULL
)
WITH CHECK (
  has_role(auth.uid(), 'delivery'::app_role)
  AND status = 'livre'::sale_status
  AND deleted_at IS NULL
);
