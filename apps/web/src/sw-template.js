// Generated at build time by vite.config.ts (offlineShell). Caches the app shell
// and bundled runtime assets only; never intercepts relays, gateways or artifact
// downloads (all cross-origin), and never caches model bytes (those live in OPFS).
const VERSION = '__VERSION__';
const ASSETS = __ASSETS__;
const CACHE = `wexare-shell-${VERSION}`;
/** How long a page load waits for the network before opening the saved app. */
const NAVIGATION_TIMEOUT_MS = 3000;

// `cache: 'reload'` skips the HTTP cache, so the saved page and its assets come
// from the same deployment.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' })))));
});

// A new version waits until the page asks for it ('skip-waiting') or every tab
// of the old one is closed. Taking over a running page would delete the old
// version's files while that page may still load them (workers, wasm).
// A page asks whether a file is part of this version ({ has: './assets/…' }), to
// tell whether it already runs this version.
self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
  else if (typeof e.data?.has === 'string') e.ports[0]?.postMessage(ASSETS.includes(e.data.has));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('wexare-shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Servers may send `Vary: Origin`; module scripts are requested with an Origin
// header that the precache requests lacked, so ignore Vary. Asset names are
// content-hashed, so query strings (e.g. sqlite's `?vfs=`) can be ignored too;
// cached responses are re-wrapped so workers keep their requested URL (query included).
const MATCH = { cacheName: CACHE, ignoreVary: true, ignoreSearch: true };
const fresh = (r) => new Response(r.body, r);

/** The network's page when it answers quickly; otherwise the saved one (offline, or a very slow connection). */
async function navigate(request) {
  const network = fetch(request);
  const quick = await Promise.race([network.catch(() => null), new Promise((r) => setTimeout(r, NAVIGATION_TIMEOUT_MS, null))]);
  if (quick) return quick;
  const saved = await caches.match('./', MATCH);
  return saved ? fresh(saved) : network;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // The host's own endpoints (Vercel Analytics): straight to the network, never saved.
  if (url.pathname.startsWith('/_vercel/')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(navigate(e.request));
    return;
  }
  e.respondWith(caches.match(e.request, MATCH).then((r) => (r ? fresh(r) : fetch(e.request))));
});
