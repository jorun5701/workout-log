const CACHE = "workout-log:" + self.registration.scope + ":v0.3.1";
const assets = [
  "./",
  "./index.html",
  "./model.js",
  "./app.js",
  "./weekly-plan.json",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
];
const urls = new Set(
  assets.map((path) => new URL(path, self.registration.scope).href),
);
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(
          assets.map((path) => new Request(path, { cache: "reload" })),
        ),
      ),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (k) =>
                k.startsWith("workout-log:" + self.registration.scope + ":") &&
                k !== CACHE,
            )
            .map((k) => caches.delete(k)),
        ),
      ),
  );
});
self.addEventListener("fetch", (event) => {
  if (event.request.method === "GET" && urls.has(event.request.url)) {
    event.respondWith(
      caches
        .open(CACHE)
        .then(
          async (cache) =>
            (await cache.match(event.request)) || fetch(event.request),
        ),
    );
  }
});
