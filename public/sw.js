// Offline = last loaded data. Network first everywhere; cache only as a fallback.
const V = 'ff-v2';
const SHELL = ['/', '/admin', '/app.css?v=2', '/shared.js?v=2', '/app.js?v=2', '/admin.js?v=1', '/india', '/india.js?v=1', '/manifest.webmanifest', '/icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

function marked(res) {
  const h = new Headers(res.headers); h.set('x-ff-cache', '1');
  return res.blob().then((b) => new Response(b, { status: res.status, statusText: res.statusText, headers: h }));
}

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const isApi = url.pathname === '/api/data' || url.pathname === '/api/me' || url.pathname === '/api/india';
  if (url.pathname.startsWith('/api/') && !isApi) return;
  const cacheKey = isApi ? url.pathname : req;
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(V).then((c) => c.put(cacheKey, copy)); }
      return res;
    }).catch(() => caches.match(cacheKey).then((hit) => {
      if (hit) return isApi ? marked(hit) : hit;
      if (req.mode === 'navigate') return caches.match('/');
      return Response.error();
    }))
  );
});
