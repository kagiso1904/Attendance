const version = "edt-shell-v5.0";
const shell = [
  "/",
  "/style.css",
  "/campus.svg",
  "/vendor/public-sans.woff2",
  "/vendor/source-serif-4.woff2",
  "/extensions.js",
  "/locales.js",
  "/app.js",
  "/campus.js",
  "/vendor/workspace.js",
  "/five.css",
  "/portal.html",
  "/vendor/quad.svg",
  "/reports.js",
  "/icon.svg",
  "/manifest.webmanifest",
];
self.addEventListener("install", (ev) =>
  ev.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(shell).then(() => self.skipWaiting())),
  ),
);
self.addEventListener("activate", (ev) =>
  ev.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("edt-shell-") && k !== version)
            .map((k) => caches.delete(k)),
        ),
      ),
  ),
);
self.addEventListener("fetch", (ev) => {
  const url = new URL(ev.request.url);
  if (
    ev.request.method === "GET" &&
    url.origin === location.origin &&
    shell.includes(url.pathname)
  )
    ev.respondWith(fetch(ev.request).catch(() => caches.match(url.pathname)));
});
