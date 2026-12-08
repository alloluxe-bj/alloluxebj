DROP POLICY IF EXISTS "Authenticated can read profile presence" ON public.profiles;
CREATE POLICY "Authenticated can read profile presence"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  id = (SELECT auth.uid())
  OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role)
  OR EXISTS (
    SELECT 1
    FROM public.conversation_participants AS mine
    JOIN public.conversation_participants AS theirs
      ON theirs.conversation_id = mine.conversation_id
    WHERE mine.user_id = (SELECT auth.uid())
      AND theirs.user_id = profiles.id
  )
  OR EXISTS (
    SELECT 1
    FROM public.sales AS s
    WHERE s.deleted_at IS NULL
      AND (
        (s.assistant_id = (SELECT auth.uid()) AND (s.assigned_to = profiles.id OR s.created_by = profiles.id))
        OR
        (s.assigned_to = (SELECT auth.uid()) AND COALESCE(s.assistant_id, s.created_by) = profiles.id)
      )
  )
);

DROP POLICY IF EXISTS "Auth users read custom_articles" ON public.custom_articles;
CREATE POLICY "Auth users read custom_articles"
ON public.custom_articles
FOR SELECT
TO authenticated
USING (
  created_by = (SELECT auth.uid())
  OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
  OR public.has_role((SELECT auth.uid()), 'assistant'::public.app_role)
  OR public.has_role((SELECT auth.uid()), 'supervisor'::public.app_role)
  OR public.has_role((SELECT auth.uid()), 'supplier'::public.app_role)
);

DROP POLICY IF EXISTS "voice-notes auth read" ON storage.objects;
CREATE POLICY "voice-notes auth read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'voice-notes'
  AND (
    owner_id = (SELECT auth.uid()::text)
    OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    OR EXISTS (
      SELECT 1
      FROM public.messages AS m
      WHERE m.voice_url = storage.objects.name
        AND public.is_conversation_member(m.conversation_id, (SELECT auth.uid()))
    )
  )
);

DROP POLICY IF EXISTS "chat-media authenticated read" ON storage.objects;
CREATE POLICY "chat-media authenticated read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'chat-media'
  AND (
    owner_id = (SELECT auth.uid()::text)
    OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    OR EXISTS (
      SELECT 1
      FROM public.messages AS m
      WHERE (m.media_url = storage.objects.name OR m.media_thumb_url = storage.objects.name)
        AND public.is_conversation_member(m.conversation_id, (SELECT auth.uid()))
    )
  )
);

DROP POLICY IF EXISTS "article images read" ON storage.objects;
CREATE POLICY "article images read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'article-images'
  AND (
    owner_id = (SELECT auth.uid()::text)
    OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    OR EXISTS (
      SELECT 1
      FROM public.sales AS s
      WHERE s.deleted_at IS NULL
        AND (
          s.items->>'color_image' = storage.objects.name
          OR s.second_item->>'color_image' = storage.objects.name
          OR s.third_item->>'color_image' = storage.objects.name
          OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements(COALESCE(s.extra_items, '[]'::jsonb)) AS item
            WHERE item->>'color_image' = storage.objects.name
          )
        )
    )
  )
);