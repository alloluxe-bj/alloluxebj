// FCM messaging service worker (préparation).
// Activation réelle nécessite la config Firebase + FCM_SERVER_KEY (à fournir).
// Tant que ce SW n'est pas enregistré côté client, il ne fait rien.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// Placeholder push handler — sera remplacé par firebase-messaging quand activé.
self.addEventListener("push", (event) => {
  try {
    const data = event.data ? event.data.json() : {};
    const title = data.title || "AllôLuxe";
    const body = data.body || "";
    event.waitUntil(self.registration.showNotification(title, { body, icon: "/favicon.ico" }));
  } catch (_) { /* noop */ }
});
