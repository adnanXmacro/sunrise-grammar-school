// Service worker: keeps the app shell available offline. API calls are never cached.
const CACHE = 'sunrise-v2';
const SHELL = ['/', '/css/app.css', '/js/app.js', '/js/api.js', '/js/ui.js', '/js/icons.js',
  '/js/views/login.js', '/js/views/home.js', '/js/views/posts.js', '/js/views/work.js', '/js/views/more.js', '/js/views/admin.js',
  '/icons/icon.svg', '/manifest.webmanifest'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Network first so a new deploy shows up straight away; fall back to the cache when offline.
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
    return res;
  }).catch(() => caches.match(r).then(hit => hit || caches.match('/'))));
});
