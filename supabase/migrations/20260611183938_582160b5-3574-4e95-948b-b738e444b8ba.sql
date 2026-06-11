ALTER TABLE public.conversation_participants
  ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;

-- When a new message arrives, un-hide for all participants automatically.
CREATE OR REPLACE FUNCTION public.unhide_conversation_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.conversation_participants
     SET hidden_at = NULL
   WHERE conversation_id = NEW.conversation_id
     AND hidden_at IS NOT NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_unhide_conversation_on_message ON public.messages;
CREATE TRIGGER trg_unhide_conversation_on_message
AFTER INSERT ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.unhide_conversation_on_message();