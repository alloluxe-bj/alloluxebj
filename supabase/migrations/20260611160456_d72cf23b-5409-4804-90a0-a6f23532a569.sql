
CREATE POLICY "voice-notes auth read" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'voice-notes');
CREATE POLICY "voice-notes auth upload" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'voice-notes' AND (storage.foldername(name))[1] = auth.uid()::text
  );
CREATE POLICY "voice-notes owner delete" ON storage.objects
  FOR DELETE TO authenticated USING (
    bucket_id = 'voice-notes' AND owner = auth.uid()
  );
