// Deprecated — replaced by /sw-push.js. Kept as kill-switch to unregister old installs.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    try { await self.registration.unregister(); } catch (_) {}
    const clients = await self.clients.matchAll();
    for (const c of clients) { try { c.navigate(c.url); } catch (_) {} }
  })());
});
