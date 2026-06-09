// Browser-side Web Push helpers. No Firebase dependency.
import { VAPID_PUBLIC_KEY } from "./vapid.public";
import { subscribeToPush } from "./push.functions";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

let registering = false;

export async function enablePush(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return false;
  }
  if (registering) return false;
  registering = true;
  try {
    // Permission
    let perm = Notification.permission;
    if (perm === "default") {
      perm = await Notification.requestPermission();
    }
    if (perm !== "granted") return false;

    // Register SW (idempotent)
    const reg = await navigator.serviceWorker.register("/sw-push.js", { scope: "/" });
    await navigator.serviceWorker.ready;

    // Existing subscription?
    let sub = await reg.pushManager.getSubscription();
    if (sub) {
      // Validate it still matches our VAPID public key; otherwise unsubscribe and recreate.
      const expected = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
      const current = new Uint8Array(sub.options.applicationServerKey ?? new ArrayBuffer(0));
      const sameKey = current.length === expected.length
        && expected.every((v, i) => v === current[i]);
      if (!sameKey) {
        await sub.unsubscribe().catch(() => {});
        sub = null;
      }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY).buffer as ArrayBuffer,
      });
    }

    const json: any = sub.toJSON();
    if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) return false;
    await subscribeToPush({
      data: {
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
        user_agent: navigator.userAgent.slice(0, 500),
      },
    });
    return true;
  } catch {
    return false;
  } finally {
    registering = false;
  }
}
