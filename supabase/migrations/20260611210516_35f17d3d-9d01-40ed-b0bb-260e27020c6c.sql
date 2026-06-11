
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_online BOOLEAN NOT NULL DEFAULT false;

-- Allow any authenticated user to read presence info on profiles (already covered by existing SELECT policy if broad; add safe one).
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='profiles' AND policyname='Authenticated can read profile presence'
  ) THEN
    CREATE POLICY "Authenticated can read profile presence"
      ON public.profiles FOR SELECT TO authenticated USING (true);
  END IF;
END $$;

ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
