
-- 1. Loosen calls table for group support
ALTER TABLE public.calls ALTER COLUMN callee_id DROP NOT NULL;
ALTER TABLE public.calls ADD COLUMN IF NOT EXISTS is_group boolean NOT NULL DEFAULT false;

-- 2. Call participants
CREATE TABLE IF NOT EXISTS public.call_participants (
  call_id uuid NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'invited',
  joined_at timestamptz,
  left_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (call_id, user_id),
  CONSTRAINT call_participants_status_chk CHECK (status IN ('invited','joined','declined','left','missed'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.call_participants TO authenticated;
GRANT ALL ON public.call_participants TO service_role;

ALTER TABLE public.call_participants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Conv members can view call participants" ON public.call_participants
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.calls c
      WHERE c.id = call_participants.call_id
        AND public.is_conversation_member(c.conversation_id, auth.uid())
    )
  );

CREATE POLICY "Conv members can add call participants" ON public.call_participants
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.calls c
      WHERE c.id = call_participants.call_id
        AND public.is_conversation_member(c.conversation_id, auth.uid())
    )
  );

CREATE POLICY "Users can update their own participation" ON public.call_participants
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- 3. Call-history messages
ALTER TYPE public.message_kind ADD VALUE IF NOT EXISTS 'call';
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS call_id uuid REFERENCES public.calls(id) ON DELETE SET NULL;

-- 4. Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.call_participants;
