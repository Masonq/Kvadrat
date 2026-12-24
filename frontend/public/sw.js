// Pages always come from the network first, so a deploy is visible at once; the cache is only for being offline.
const C = 'kvart-1'
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.add('/'))) })
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())))
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { if (r.ok && u.pathname === '/') { const k = r.clone(); caches.open(C).then((c) => c.put('/', k)) } return r }).catch(() => caches.match('/')))
  } else if (u.pathname.startsWith('/art/')) {   // names never change, so ask the server first
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); caches.open(C).then((c) => c.put(e.request, k)) } return r }).catch(() => caches.match(e.request)))
  } else if (u.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); caches.open(C).then((c) => c.put(e.request, k)) } return r })))
  }
})
