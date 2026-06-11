// AllôLuxe — Web Push service worker with call actions and lock-screen support.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {
    data = { title: "AllôLuxe", body: event.data && event.data.text() };
  }
  const isCall = data.data && data.data.kind === "call";
  const options = {
    body: data.body || "",
    icon: data.icon || "/favicon.ico",
    badge: "/favicon.ico",
    tag: data.tag || undefined,
    vibrate: isCall ? [400, 200, 400, 200, 400, 200, 400] : [200, 100, 200],
    requireInteraction: !!data.requireInteraction || isCall,
    renotify: true,
    silent: false,
    actions: data.actions || (isCall
      ? [{ action: "accept", title: "Accepter" }, { action: "decline", title: "Refuser" }]
      : []),
    data: { url: data.url || "/", ...(data.data || {}) },
  };
  event.waitUntil(self.registration.showNotification(data.title || "AllôLuxe", options));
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
        if ("focus" in c) { c.navigate(url); return c.focus(); }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    }),
  );
});
