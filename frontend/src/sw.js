/**
 * Abre la aplicación sin red. Guarda todos sus ficheros al instalarse y nunca toca la API: de los datos se encarga la sincronización.
 * `scripts/sw.mjs` sustituye los dos valores al construir. Una versión nueva espera a que el usuario la acepte o cierre la aplicación.
 */
const VERSION = '__VERSION__', FILES = ['__FILES__'], CACHE = `ogaspendio-${VERSION}`;

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith('ogaspendio-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'activar') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request.mode === 'navigate' ? '/' : e.request)).then((r) => r ?? fetch(e.request)));
});
