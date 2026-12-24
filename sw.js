// Saves the app on this computer so it opens without internet.
// The app shell and the KJV (data/kjv.js) are precached. Other Bible versions are large
// (~4 MB each), so they are NOT precached: each one is saved automatically
// the first time it is opened while online, and works offline after that.
// Updates: bump CACHE and the ?v= asset version together with ASSET_V in
// js/app.js and the asset URLs in index.html. The page registers this worker
// with updateViaCache:'none' and checks for updates on load, so a new worker
// is found straight away instead of after the host's HTTP cache expires
// (GitHub Pages sends max-age=600). skipWaiting + clients.claim below make
// the new worker take over immediately; the page then shows an
// "update ready — refresh" notice rather than reloading mid-service.
const CACHE = 'church-presenter-v30';
const V = '?v=20261224-blank-customizable-plan';
const FILES = ['./', 'index.html', 'css/app.css' + V, 'js/app.js' + V, 'js/parser.js' + V, 'data/kjv.js' + V, 'vendor/anthropic-sdk.mjs'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE)
    // Cache files one by one so a single missing file cannot kill the whole
    // install. cache:'reload' bypasses the HTTP cache, so precaching after an
    // update cannot quietly store the previous version's files.
    .then(c => Promise.all(FILES.map(f => c.add(new Request(f, {cache:'reload'})).catch(() => {}))))
    .then(() => self.skipWaiting())
));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const mine = u.origin === location.origin, fonts = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (!mine && !fonts) return;
  // Network first so updates arrive; runtime-cache successful responses
  // (this is what saves a Bible version for offline use once it has been opened online).
  // App files revalidate with the server (cache:'no-cache') instead of trusting
  // the HTTP cache, whose max-age could otherwise serve last week's app.js.
  // Media/range requests are left alone so video seeking keeps working.
  const appFile = mine && (r.mode === 'navigate' || /\.(?:html|css|js|mjs)$/.test(u.pathname) || u.pathname.endsWith('/'));
  const net = appFile ? fetch(r.url, {cache:'no-cache', credentials:'same-origin'}) : fetch(r);
  e.respondWith(net.then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
      return res;
    }).catch(async () => {
      const hit = await caches.match(r, {ignoreSearch:true});
      if (hit) return hit;
      // Only page navigations fall back to the app shell. Returning index.html for a
      // data file (e.g. an uncached Bible version) used to surface as a confusing
      // JSON parse error; a clear 503 lets the app explain what is actually wrong.
      if (r.mode === 'navigate') {
        const shell = await caches.match('index.html');
        if (shell) return shell;
      }
      return new Response('Offline, and this file has not been saved on this computer yet.', {status:503, headers:{'Content-Type':'text/plain'}});
    }));
});
