// Server-only Web Push sender. Never import from client code.
import webpush from "web-push";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } from "./vapid.server";
import { generateTtsAudioUrl } from "./tts.server";

let configured = false;
function ensureConfigured() {
  if (configured) return;
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  configured = true;
}

export type PushPayload = {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
  icon?: string;
  requireInteraction?: boolean;
  actions?: { action: string; title: string }[];
  data?: Record<string, unknown>;
  /** When set, the server pre-generates a French TTS MP3 (ElevenLabs) and
   *  attaches its URL to the push payload. The SW broadcasts it to any open
   *  client which plays it immediately. When the app is closed/locked, the
   *  system notification sound + vibration handle the alert. */
  tts_text?: string;
};

async function buildBody(payload: PushPayload): Promise<string> {
  let audioUrl: string | null = null;
  // Speak the title + body for clearest alert, or the dedicated tts_text override
  const text = payload.tts_text ?? `${payload.title}. ${payload.body ?? ""}`.trim();
  if (text) audioUrl = await generateTtsAudioUrl(text);
  return JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag,
    icon: payload.icon,
    requireInteraction: payload.requireInteraction,
    actions: payload.actions,
    data: { ...(payload.data || {}), audioUrl, ttsText: text || undefined },
  });
}

export async function sendWebPushToUser(userId: string, payload: PushPayload): Promise<number> {
  ensureConfigured();
  const { data: subs } = await supabaseAdmin
    .from("push_subscriptions")
    .select("id,endpoint,p256dh,auth")
    .eq("user_id", userId);
  if (!subs || !subs.length) return 0;

  const body = await buildBody(payload);
  let sent = 0;
  await Promise.allSettled(
    subs.map(async (s: any) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
        );
        sent++;
      } catch (err: any) {
        if (err && (err.statusCode === 410 || err.statusCode === 404)) {
          await supabaseAdmin.from("push_subscriptions").delete().eq("id", s.id);
        }
      }
    }),
  );
  return sent;
}

export async function sendWebPushToUsers(userIds: string[], payload: PushPayload): Promise<number> {
  let total = 0;
  for (const id of userIds) total += await sendWebPushToUser(id, payload);
  return total;
}

export async function sendWebPushToRole(role: "admin" | "assistant" | "delivery" | "supplier", payload: PushPayload): Promise<number> {
  const { data: roles } = await supabaseAdmin
    .from("user_roles").select("user_id").eq("role", role as any);
  const ids = (roles ?? []).map((r: any) => r.user_id);
  return sendWebPushToUsers(ids, payload);
}
