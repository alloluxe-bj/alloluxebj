
ALTER TYPE public.message_kind ADD VALUE IF NOT EXISTS 'image';
ALTER TYPE public.message_kind ADD VALUE IF NOT EXISTS 'sticker';

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS media_url TEXT,
  ADD COLUMN IF NOT EXISTS media_thumb_url TEXT,
  ADD COLUMN IF NOT EXISTS media_mime TEXT,
  ADD COLUMN IF NOT EXISTS media_width INTEGER,
  ADD COLUMN IF NOT EXISTS media_height INTEGER;
