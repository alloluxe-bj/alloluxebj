DROP POLICY IF EXISTS "Authenticated can read settings" ON public.app_settings;
CREATE POLICY "Authenticated can read settings"
ON public.app_settings
FOR SELECT
TO authenticated
USING (
  key = 'holiday_promo'
  OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
);