// Pages always come from the network first, so a deploy is visible at once; the cache is only for being offline.
const C = 'kvart-2'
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
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data.json() } catch { /* empty push */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Kvart', { body: d.body || '', icon: '/icon-192.png?v=3', badge: '/icon-192.png?v=3', tag: d.url || 'kvart', renotify: true, data: { url: d.url || '/' } }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const to = new URL(e.notification.data.url, location.origin)
  if (to.origin !== location.origin) return
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (l) => {
    for (const c of l) { try { await c.focus(); return await c.navigate(to.href) } catch { /* not controlled yet */ } }
    return self.clients.openWindow(to.href)
  }))
})
