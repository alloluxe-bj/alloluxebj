// AllôLuxe — Web Push service worker with call actions, lock-screen support,
// and TTS audio broadcast to open clients (for instant vocal alert).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {
    data = { title: "AllôLuxe", body: event.data && event.data.text() };
  }
  const payloadData = data.data || {};
  const isCall = payloadData.kind === "call";
  const audioUrl = payloadData.audioUrl || null;
  const ttsText = payloadData.ttsText || `${data.title || ""}. ${data.body || ""}`.trim();

  const options = {
    body: data.body || "",
    icon: data.icon || "/favicon.ico",
    badge: "/favicon.ico",
    tag: data.tag || undefined,
    // Long, perceptible vibration — repeated for stronger feedback
    vibrate: isCall
      ? [500, 200, 500, 200, 500, 200, 500, 200, 500]
      : [400, 150, 400, 150, 400],
    requireInteraction: !!data.requireInteraction || isCall,
    renotify: true,
    silent: false,
    actions: data.actions || (isCall
      ? [{ action: "accept", title: "Accepter" }, { action: "decline", title: "Refuser" }]
      : []),
    data: { url: data.url || "/", ...payloadData },
  };

  event.waitUntil((async () => {
    // 1) Show the system notification (works locked / closed / background)
    await self.registration.showNotification(data.title || "AllôLuxe", options);
    // 2) Broadcast audio info to any open client for immediate vocal playback.
    //    If a tab is open and visible (or in background), the client plays the
    //    MP3 (ElevenLabs) when available, else falls back to SpeechSynthesis.
    try {
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of clients) {
        c.postMessage({
          type: "allo-luxe:push-alert",
          audioUrl,
          ttsText,
          title: data.title || "",
          body: data.body || "",
        });
      }
    } catch (_) { /* noop */ }
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const action = event.action;
  const data = event.notification.data || {};
  let url = data.url || "/";
  if (data.kind === "call") {
    url = `/messages?callId=${encodeURIComponent(data.callId || "")}&callAction=${action || "open"}`;
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) {
          // Forward audio so the focused tab plays it on user gesture
          try {
            c.postMessage({
              type: "allo-luxe:push-alert",
              audioUrl: data.audioUrl || null,
              ttsText: data.ttsText || "",
              title: event.notification.title || "",
              body: event.notification.body || "",
              fromClick: true,
            });
          } catch (_) {}
          c.navigate(url); return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    }),
  );
});
