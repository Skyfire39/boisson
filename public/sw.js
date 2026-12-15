// Service worker : l'application s'ouvre et fonctionne sans réseau.
// Les données vivent dans IndexedDB ; ici on ne met en cache que l'application.
// Un cache par version de l'application (paramètre ?v= posé à l'enregistrement) :
// à chaque déploiement, les pages hors ligne sont téléchargées à nouveau.
const VERSION = new URL(self.location.href).searchParams.get("v") || "0";
const CACHE = `boissons-v3-${VERSION}`;
const PAGES = ["/", "/vente", "/retour", "/clients", "/emballages", "/produits", "/stock", "/documents", "/parametres", "/plus", "/hors-ligne"];
const HORS_LIGNE = "/hors-ligne";
// Réseau lent (3G, Edge) : au-delà de ce délai on affiche la copie en cache
// et la page à jour est enregistrée en arrière-plan pour la prochaine fois.
const DELAI_RESEAU = 3000;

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
  const reseau = fetch(req).then((rep) => {
    if (rep.ok) cache.put(req, rep.clone());
    return rep;
  });
  reseau.catch(() => {}); // évite une erreur non gérée si le cache a déjà répondu

  const enCache = () => cache.match(req);
  const delai = new Promise((ok) => setTimeout(ok, DELAI_RESEAU, "delai"));
  try {
    const premier = await Promise.race([reseau, delai]);
    if (premier !== "delai") return premier;
    // Trop lent : la copie en cache si elle existe, sinon on continue d'attendre.
    return (await enCache()) || (await reseau);
  } catch {
    return (await enCache()) || (repli && (await cache.match(repli))) || Response.error();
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
    event.respondWith(reseauDabord(req, HORS_LIGNE));
  } else {
    event.respondWith(reseauDabord(req));
  }
});
