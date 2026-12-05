// Service worker : l'application s'ouvre et fonctionne sans réseau.
// Les données vivent dans IndexedDB ; ici on ne met en cache que l'application.
const CACHE = "boissons-v2";
const PAGES = ["/", "/vente", "/retour", "/clients", "/emballages", "/produits", "/stock", "/documents", "/parametres", "/plus"];

// Pré-cache : chaque page + les scripts / styles qu'elle référence.
async function preCacher() {
  const c = await caches.open(CACHE);
  const statiques = new Set(["/manifest.webmanifest", "/icon-192.png", "/icon.svg"]);
  await Promise.allSettled(
    PAGES.map(async (p) => {
      const rep = await fetch(p, { cache: "no-store" });
      if (!rep.ok) return;
      await c.put(p, rep.clone());
      const html = await rep.text();
      for (const m of html.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)) statiques.add(m[0]);
    }),
  );
  await Promise.allSettled([...statiques].map((u) => c.add(u)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(preCacher());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

async function reseauDabord(req, repli) {
  const cache = await caches.open(CACHE);
  try {
    const rep = await fetch(req);
    if (rep.ok) cache.put(req, rep.clone());
    return rep;
  } catch {
    return (await cache.match(req, { ignoreSearch: false })) || (repli && (await cache.match(repli))) || Response.error();
  }
}

async function cacheDabord(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const rep = await fetch(req);
  if (rep.ok) cache.put(req, rep.clone());
  return rep;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase, WhatsApp… : jamais en cache

  if (url.pathname.startsWith("/_next/static/") || /\.(png|svg|ico|webmanifest|woff2?)$/.test(url.pathname)) {
    event.respondWith(cacheDabord(req));
  } else if (req.mode === "navigate") {
    event.respondWith(reseauDabord(req, "/"));
  } else {
    event.respondWith(reseauDabord(req));
  }
});
