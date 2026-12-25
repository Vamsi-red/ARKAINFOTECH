// Service worker: push notifications only (no offline caching). Sent by src/lib/push.ts as JSON { title, body, url }.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Arka Infotech", { body: d.body || "", icon: "/icon.png", badge: "/icon.png", data: { url: d.url || "/portal/notifications" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || "/portal/notifications", self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.location.origin));
    return open ? open.navigate(url.href).then((c) => (c || open).focus()) : self.clients.openWindow(url.href);
  }));
});
