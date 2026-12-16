// ВодоЩит offline support: the app shell and the "Помогни" screen (with 112) must open with no signal.
// Bump VERSION when the list below changes.
// Pages and API data: network first, cached copy if offline. Static assets: cache first.
// When a page load fails and nothing is saved for it, say whether it is the connection or the site and link
// the status page (status-guard.js, a copy of noahs-uppies edge/guard/status-guard.js).
importScripts("/status-guard.js");
const GUARD = { name: { bg: "ВодоЩит", en: "Flood Shield" }, slug: "shield", lang: "auto", accent: "#1c4a75" };
const VERSION = "v1";
const SHELL = ["/", "/karta", "/reki", "/pomogni", "/pomogni/signal", "/nastroiki", "/manifest.webmanifest", "/app-icon/192"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // other sites (geocoding) go straight to the network
  if (url.searchParams.has("status-guard")) return; // the status guard checking the site: never cached

  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
    return;
  }

  // Page loads: the network, kept for offline; with no signal the saved page or "Помогни". When the host fails
  // (down, or over a hosting limit) the saved page, and with none the status notice.
  if (req.mode === "navigate") {
    e.respondWith(
      self.StatusGuard.navigate(e, GUARD, (r, why) =>
        caches.match(r).then((hit) => hit || (why === "offline" ? caches.match("/pomogni") : undefined)),
      ).then((res) => {
        if (res.ok && !res.headers.has("x-status-guard")) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      }),
    );
    return;
  }

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches
          .match(req)
          .then((hit) => hit || (req.mode === "navigate" ? caches.match("/pomogni") : undefined))
          .then((hit) => hit || new Response("Няма връзка / No connection", { status: 503 })),
      ),
  );
});

// Push alerts: show the notification, and open the right screen when it is tapped.
self.addEventListener("push", (e) => {
  let data = {};
  try {
    data = e.data ? e.data.json() : {};
  } catch {}
  e.waitUntil(
    self.registration.showNotification(data.title || "ВодоЩит", {
      body: data.body || "",
      icon: "/app-icon/192",
      badge: "/app-icon/192",
      tag: data.tag,
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c) return c.navigate(url).then((w) => (w || c).focus());
      return self.clients.openWindow(url);
    }),
  );
});
