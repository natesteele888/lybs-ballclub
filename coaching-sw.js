// LYBS Coaching (coaching.html): its own small network-first worker, scoped
// to ./coaching so it never takes over the Coaches app's sw.js. Same pattern
// as nate-brain's pwa part: versioned cache, clears only its own old caches.
const CACHE = 'lybs-coaching-20261223a';
const PREFIX = 'lybs-coaching-';
const FILES = ['./coaching.html', './css/coaching.css', './js/coaching.js', './data/drill-layer.json', './coaching.webmanifest', './assets/images/lybs-icon.png', './assets/images/lybs-primary.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin || r.cache === 'no-store' || r.cache === 'reload') return;
  e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(r, c)); } return res; }).catch(() => caches.match(r, { ignoreSearch: true })));
});
