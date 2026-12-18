/* CHESS MASTERY PWA Service Worker – Release 4.7.0.
   Neue App-Shell wird vorgeladen und danach sofort aktiviert.
   Navigationen laden online zuerst die aktuelle Seite; offline gilt der Cache.
   Trainingsdaten in localStorage / IndexedDB werden niemals angefasst. */
"use strict";

const CACHE_NAME = "chess-mastery-shell-4.7.0";
const APP_CACHE_PREFIX = "chess-mastery-shell-";
const LEGACY_APP_CACHES = new Set(["chess-mastery-v2"]);

const APP_SHELL = [
  "./?v=4.7.0",
  "./index.html?v=4.7.0",
  "./manifest.webmanifest?v=4.7.0",
  "./icon.svg?v=4.7.0"
];

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
  // Nach erfolgreichem Vorladen direkt aktivieren; App-Daten bleiben unberührt.
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((name) =>
          name !== CACHE_NAME &&
          (name.startsWith(APP_CACHE_PREFIX) || LEGACY_APP_CACHES.has(name))
        )
        .map((name) => caches.delete(name))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const requestUrl = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);

  if (
    requestUrl.origin !== scopeUrl.origin ||
    !requestUrl.pathname.startsWith(scopeUrl.pathname)
  ) {
    return;
  }

  const rootUrl = new URL("./?v=4.7.0", scopeUrl);
  const indexUrl = new URL("./index.html?v=4.7.0", scopeUrl);
  const manifestUrl = new URL("./manifest.webmanifest?v=4.7.0", scopeUrl);
  const iconUrl = new URL("./icon.svg?v=4.7.0", scopeUrl);
  const shellPaths = new Set([
    rootUrl.pathname,
    indexUrl.pathname,
    manifestUrl.pathname,
    iconUrl.pathname
  ]);

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response.ok) {
          await Promise.all([
            cache.put(rootUrl.href, response.clone()),
            cache.put(indexUrl.href, response.clone())
          ]);
          return response;
        }
        const fallback =
          await cache.match(request, { ignoreSearch: true }) ||
          await cache.match(indexUrl.href, { ignoreSearch: true }) ||
          await cache.match(rootUrl.href, { ignoreSearch: true });
        return fallback || response;
      } catch (error) {
        const fallback =
          await cache.match(request, { ignoreSearch: true }) ||
          await cache.match(indexUrl.href, { ignoreSearch: true }) ||
          await cache.match(rootUrl.href, { ignoreSearch: true });
        if (fallback) return fallback;
        throw error;
      }
    })());
    return;
  }

  if (shellPaths.has(requestUrl.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: true });
      return cached || fetch(request);
    })());
  }
});
