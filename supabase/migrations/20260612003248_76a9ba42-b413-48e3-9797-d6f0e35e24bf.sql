
CREATE TABLE IF NOT EXISTS public.message_status (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  delivered_at timestamptz,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

GRANT SELECT, INSERT, UPDATE ON public.message_status TO authenticated;
GRANT ALL ON public.message_status TO service_role;

ALTER TABLE public.message_status ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read msg status" ON public.message_status
  FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

CREATE POLICY "self insert msg status" ON public.message_status
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_conversation_member(conversation_id, auth.uid()));

CREATE POLICY "self update msg status" ON public.message_status
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid());

CREATE INDEX IF NOT EXISTS idx_message_status_msg ON public.message_status(message_id);
CREATE INDEX IF NOT EXISTS idx_message_status_conv_user ON public.message_status(conversation_id, user_id);

ALTER PUBLICATION supabase_realtime ADD TABLE public.message_status;
