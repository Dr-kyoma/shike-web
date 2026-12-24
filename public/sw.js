/* ==========================================================================
   Shike Web ("拾课") Service Worker — Relative-Path Safe (Subpath & Root)
   ========================================================================== */

const CACHE_VERSION = "shike-web-v2.3.0";
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const ASSETS_CACHE = `${CACHE_VERSION}-assets`;
const CATALOG_CACHE_PREFIX = `${CACHE_VERSION}-catalog-`;
const META_CACHE = `${CACHE_VERSION}-meta`;

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./notice.json",
  "./icons/favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

let latestCatalogHash = "";

function resolveRelative(path) {
  return new URL(path, self.registration.scope).href;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((rel) =>
            cache.add(new Request(resolveRelative(rel), { cache: "reload" })),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const validStaticCaches = new Set([SHELL_CACHE, ASSETS_CACHE, META_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (validStaticCaches.has(key)) return Promise.resolve();
            if (key.startsWith(CATALOG_CACHE_PREFIX) && latestCatalogHash) {
              if (key === `${CATALOG_CACHE_PREFIX}${latestCatalogHash}`) {
                return Promise.resolve();
              }
            }
            if (key.startsWith("shike-")) {
              return caches.delete(key);
            }
            return Promise.resolve();
          }),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data && data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function notifyClientsCatalogUpdated(hash, generatedAt) {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clients) {
    client.postMessage({
      type: "CATALOG_UPDATED",
      hash,
      generatedAt,
    });
  }
}

async function handleCatalogMeta(request) {
  const cache = await caches.open(META_CACHE);
  const previousResp = await cache.match(request);
  let previousHash = latestCatalogHash;
  if (!previousHash && previousResp) {
    try {
      const prevJson = await previousResp.clone().json();
      if (prevJson && prevJson.content_hash) previousHash = String(prevJson.content_hash);
    } catch {
      // ignore
    }
  }

  try {
    const fresh = await fetch(request, { cache: "no-store" });
    if (fresh && fresh.ok) {
      await cache.put(request, fresh.clone());
      try {
        const meta = await fresh.clone().json();
        const nextHash = meta && meta.content_hash ? String(meta.content_hash) : "";
        if (nextHash) {
          latestCatalogHash = nextHash;
          if (previousHash && previousHash !== nextHash) {
            void notifyClientsCatalogUpdated(nextHash, meta.generated_at || "");
          }
        }
      } catch {
        // ignore parse failure
      }
      return fresh;
    }
    if (previousResp) return previousResp;
    return fresh;
  } catch {
    if (previousResp) return previousResp;
    return new Response(JSON.stringify({ error: "offline" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}

async function handlePublicCatalog(request) {
  const hashFromQuery = new URL(request.url).searchParams.get("v") || latestCatalogHash;
  const cacheName = hashFromQuery
    ? `${CATALOG_CACHE_PREFIX}${hashFromQuery}`
    : `${CATALOG_CACHE_PREFIX}default`;

  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      await cache.put(request, fresh.clone());
      // Remove stale hash-keyed catalog caches once the new hash is cached
      const allKeys = await caches.keys();
      await Promise.all(
        allKeys
          .filter((k) => k.startsWith(CATALOG_CACHE_PREFIX) && k !== cacheName)
          .map((k) => caches.delete(k)),
      );
      return fresh;
    }
    return fresh;
  } catch {
    // Offline fallback: search any existing catalog cache
    const allKeys = await caches.keys();
    for (const key of allKeys) {
      if (!key.startsWith(CATALOG_CACHE_PREFIX)) continue;
      const oldCache = await caches.open(key);
      const hit = await oldCache.match(request, { ignoreSearch: true });
      if (hit) return hit;
    }
    return new Response(JSON.stringify({ error: "catalog_offline" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}

async function handleCacheFirstAsset(request) {
  const cache = await caches.open(ASSETS_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const fresh = await fetch(request);
  if (fresh && fresh.ok) {
    await cache.put(request, fresh.clone());
  }
  return fresh;
}

async function handleNetworkFirstShell(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      await cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    const exact = await cache.match(request);
    if (exact) return exact;
    if (request.mode === "navigate") {
      const indexHit = await cache.match(resolveRelative("./index.html"));
      if (indexHit) return indexHit;
    }
    throw new Error("Offline and not cached");
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const scopeUrl = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scopeUrl.pathname)) return;

  const relPath = url.pathname.slice(scopeUrl.pathname.length);

  if (relPath === "data/catalog-meta.json") {
    event.respondWith(handleCatalogMeta(request));
    return;
  }

  if (relPath === "data/public-catalog.json") {
    event.respondWith(handlePublicCatalog(request));
    return;
  }

  if (relPath.startsWith("assets/")) {
    event.respondWith(handleCacheFirstAsset(request));
    return;
  }

  if (
    request.mode === "navigate" ||
    relPath === "" ||
    relPath === "index.html" ||
    relPath === "manifest.webmanifest" ||
    relPath === "notice.json"
  ) {
    event.respondWith(handleNetworkFirstShell(request));
    return;
  }

  // Icons & other static files: stale-while-revalidate
  event.respondWith(
    caches.open(SHELL_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      const networkPromise = fetch(request)
        .then((res) => {
          if (res && res.ok) cache.put(request, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || networkPromise;
    }),
  );
});
