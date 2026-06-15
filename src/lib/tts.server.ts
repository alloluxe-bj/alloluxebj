// Server-only TTS helper. Generates MP3 via ElevenLabs (French female voice)
// when the connector is linked; otherwise returns null and pushes degrade to
// the system notification + browser SpeechSynthesis fallback.
// Never import from client code.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Sarah — clear French-friendly female voice
const FEMALE_FR_VOICE_ID = "EXAVITQu4vr4xnSDxMaL";
const TTS_BUCKET = "chat-media";

let cacheKey: string | null = null;
let lastUrl: string | null = null;

export async function generateTtsAudioUrl(text: string): Promise<string | null> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey || !text || text.length > 500) return null;

  // Tiny dedup: same text within 30s returns cached URL
  const key = `${text}|${Math.floor(Date.now() / 30000)}`;
  if (cacheKey === key && lastUrl) return lastUrl;

  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${FEMALE_FR_VOICE_ID}?output_format=mp3_22050_32`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.55,
            similarity_boost: 0.75,
            style: 0.3,
            use_speaker_boost: true,
            speed: 1.05,
          },
        }),
      },
    );
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    const path = `tts/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp3`;
    const { error } = await supabaseAdmin.storage.from(TTS_BUCKET)
      .upload(path, buf, { contentType: "audio/mpeg", upsert: false });
    if (error) return null;
    const { data: signed } = await supabaseAdmin.storage.from(TTS_BUCKET)
      .createSignedUrl(path, 3600);
    const url = signed?.signedUrl ?? null;
    if (url) { cacheKey = key; lastUrl = url; }
    return url;
  } catch {
    return null;
  }
}
