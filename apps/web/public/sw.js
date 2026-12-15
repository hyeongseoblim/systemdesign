const PREFIX = "study-with-job-";
const PAGES = PREFIX + "pages-v6";
const ASSETS = PREFIX + "assets-v6";
const OFFLINE = "/offline.html";
const APP_PAGES = ["/quiz", "/routine", "/diagnostic"];
const SPLASH_MASCOT = "/splash-mascot.webp?v=2";
const PAGE_LIMIT = 20;
const ASSET_LIMIT = 120;
const PRESERVED_PAGE_URLS = new Set(
  [OFFLINE, ...APP_PAGES].map((path) => new URL(path, self.location.origin).href)
);

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all([
    caches.open(PAGES).then(async (cache) => {
      await cache.add(OFFLINE);
      await Promise.allSettled(
        APP_PAGES.map(async (path) => {
          const response = await fetch(path, { headers: { Accept: "text/html" } });
          if (response.ok && response.headers.get("content-type")?.includes("text/html")) {
            await cache.put(path, response);
          }
        })
      ).catch(() => {});
    }),
    caches.open(ASSETS).then((cache) => cache.add(SPLASH_MASCOT)).catch(() => {}),
  ]));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== PAGES && key !== ASSETS)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function store(cache, key, response, limit, preserveUrls) {
  await cache.put(key, response);
  const keys = (await cache.keys()).filter((request) => !preserveUrls?.has(request.url));
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((request) => cache.delete(request)));
}

async function readPage(request, isCacheable) {
  const cache = await caches.open(PAGES);
  const path = new URL(request.url).pathname;
  let response;
  try {
    response = await fetch(request);
  } catch {
    if (isCacheable) {
      const saved = await cache.match(request) || await cache.match(path);
      if (saved) return saved;
    }
    return await cache.match(OFFLINE) || Response.error();
  }
  if (isCacheable && response.ok && response.headers.get("content-type")?.includes("text/html")) {
    try {
      const cacheKey = APP_PAGES.includes(path) ? path : request;
      await store(cache, cacheKey, response.clone(), PAGE_LIMIT, PRESERVED_PAGE_URLS);
    } catch {
      // Storage can be unavailable or full. Keep the online response usable.
    }
  }
  return response;
}

async function readAsset(request) {
  const cache = await caches.open(ASSETS);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    try {
      await store(cache, request, response.clone(), ASSET_LIMIT);
    } catch {
      // Storage can be unavailable or full.
    }
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    const isCard = /^\/cards\/[0-9a-f-]{36}$/i.test(url.pathname);
    const isAppPage = url.pathname === "/quiz" || url.pathname === "/routine" || url.pathname === "/diagnostic";
    event.respondWith(readPage(request, isCard || isAppPage));
  } else if (
    url.pathname.startsWith("/_next/static/")
    || url.pathname.startsWith("/diagrams/")
    || url.pathname === "/splash-mascot.webp"
  ) {
    event.respondWith(readAsset(request));
  }
});
