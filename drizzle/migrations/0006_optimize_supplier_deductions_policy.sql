DROP POLICY IF EXISTS "Admin manages supplier deductions" ON public.supplier_deductions;

CREATE POLICY "Admin manages supplier deductions" ON public.supplier_deductions
  FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));