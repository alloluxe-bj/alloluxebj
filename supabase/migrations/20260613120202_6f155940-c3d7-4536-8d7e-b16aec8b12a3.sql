
-- Optional time of day for delivery prioritization
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS delivery_time time NULL;

-- Allow suppliers to insert supplier-pickup sales (status='picked_up', is_pickup=true).
-- They can only insert rows attributed to themselves.
DROP POLICY IF EXISTS "Suppliers insert supplier pickups" ON public.sales;
CREATE POLICY "Suppliers insert supplier pickups"
ON public.sales FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'supplier'::app_role)
  AND created_by = auth.uid()
  AND is_pickup = true
  AND status = 'picked_up'
);

-- Suppliers can read sales they themselves created (so they see their own "Retraits ajoutés" history)
DROP POLICY IF EXISTS "Suppliers read own created sales" ON public.sales;
CREATE POLICY "Suppliers read own created sales"
ON public.sales FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'supplier'::app_role)
  AND created_by = auth.uid()
);
