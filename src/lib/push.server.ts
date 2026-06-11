// Server-only Web Push sender. Never import from client code.
import webpush from "web-push";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } from "./vapid.server";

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
};

export async function sendWebPushToUser(userId: string, payload: PushPayload): Promise<number> {
  ensureConfigured();
  const { data: subs } = await supabaseAdmin
    .from("push_subscriptions")
    .select("id,endpoint,p256dh,auth")
    .eq("user_id", userId);
  if (!subs || !subs.length) return 0;

  const body = JSON.stringify(payload);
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
        // 410 Gone / 404 → subscription expired, clean up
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

// Send to all users having any of the given roles
export async function sendWebPushToRole(role: "admin" | "assistant" | "delivery" | "supplier", payload: PushPayload): Promise<number> {
  const { data: roles } = await supabaseAdmin
    .from("user_roles").select("user_id").eq("role", role as any);
  const ids = (roles ?? []).map((r: any) => r.user_id);
  return sendWebPushToUsers(ids, payload);
}
