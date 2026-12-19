const version = "edt-shell-v3.1";
const shell = [
  "/",
  "/style.css",
  "/app.js",
  "/practice.js",
  "/reports.js",
  "/icon.svg",
  "/manifest.webmanifest",
];
self.addEventListener("install", (ev) =>
  ev.waitUntil(caches.open(version).then((c) => c.addAll(shell))),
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
