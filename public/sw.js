/* Hiranandani Communities - offline service worker.
 *
 * The "Download for offline" panel (src/offline) fills the cache with every file listed in
 * /offline-manifest.json (in the installed app it starts by itself). In addition, every page and
 * file that is opened while online is saved too. This worker serves from that cache:
 *  - page navigations: network first (4 s timeout), then the cached /index.html (SPA)
 *  - other same-origin files: cache first, then network
 *  - video Range requests are answered from the cache with 206 Partial Content
 * Cross-origin requests are never touched.
 */
const CACHE = 'hfc-offline-v1';

// Separate single-page apps inside the site, each with its own index.html
const SUB_APPS = ['/elena/', '/ebony/', '/golden-willows/'];
const SHELLS = ['/', ...SUB_APPS];

// On install, save the basic code (index.html + its scripts/styles) of all four sites, so the pages
// themselves always open offline. Pictures, videos and tours come from the offline download.
async function saveShells() {
  const cache = await caches.open(CACHE);
  for (const base of SHELLS) {
    try {
      const res = await fetch(base + 'index.html', { cache: 'no-cache' });
      if (!res.ok) continue;
      const html = await res.clone().text();
      await cache.put(self.location.origin + base + 'index.html', res);
      const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => new URL(m[1], self.location.origin + base));
      await Promise.all(refs.filter((u) => u.origin === self.location.origin).map(async (u) => {
        const r = await fetch(u.href);
        if (r.ok) await cache.put(keyOf(u), r);
      }));
    } catch { /* offline during install - the download panel fills the cache later */ }
  }
}

self.addEventListener('install', (event) => event.waitUntil(saveShells().then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Cache key = origin + path (query strings such as ?ts=123 used by the 360 tours are ignored).
// Every file is stored under this key, so lookups never need { ignoreSearch } - that option makes
// the browser scan the whole cache (~1.5 s per file with ~11,000 files) instead of a direct lookup.
const keyOf = (url) => url.origin + url.pathname;

async function fromCache(url) {
  const cache = await caches.open(CACHE);
  return cache.match(keyOf(url), { ignoreVary: true });
}

async function rangeResponse(cached, rangeHeader) {
  const blob = await cached.blob();
  const size = blob.size;
  const m = /bytes=(\d*)-(\d*)/.exec(rangeHeader || '');
  let start = m && m[1] ? parseInt(m[1], 10) : 0;
  let end = m && m[2] ? parseInt(m[2], 10) : size - 1;
  if (m && !m[1] && m[2]) { start = Math.max(0, size - parseInt(m[2], 10)); end = size - 1; } // suffix range
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  end = Math.min(end, size - 1);
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'video/mp4',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

async function cachedPage(url) {
  const cache = await caches.open(CACHE);
  // a real file (e.g. a 360 tour page /media/tours/x/index.html) - serve it as is
  const exact = await cache.match(keyOf(url), { ignoreVary: true });
  if (exact) return exact;
  const app = SUB_APPS.find((p) => url.pathname === p.slice(0, -1) || url.pathname.startsWith(p));
  const base = app || '/';
  return (await cache.match(url.origin + base + 'index.html')) || cache.match(url.origin + base);
}

async function handleNavigation(request) {
  const url = new URL(request.url);
  const network = fetch(request);
  network.catch(() => {}); // avoid an unhandled rejection when the cached page is used
  try {
    const res = await withTimeout(network, 4000);
    saveCopy(request, res);
    return res;
  } catch {
    const cached = await cachedPage(url);
    if (cached) return cached;               // offline (or very slow) and the app is downloaded
    try {
      return await network;                  // nothing cached: keep waiting for the network
    } catch {
      return new Response('Offline - open the app once with internet and download it for offline use.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }
}

async function handleAsset(request) {
  const url = new URL(request.url);
  const cached = await fromCache(url);
  if (cached) {
    const range = request.headers.get('range');
    return range ? rangeResponse(cached, range) : cached;
  }
  const res = await fetch(request);
  if (!request.headers.get('range')) saveCopy(request, res);
  return res;
}

// Keep a copy of complete, successful responses so whatever was opened online also works offline.
// (Partial video responses are skipped - full videos come from the offline download.)
function saveCopy(request, res) {
  if (!res || res.status !== 200 || res.type !== 'basic') return;
  const url = new URL(request.url);
  const type = res.headers.get('Content-Type') || '';
  // an SPA fallback page (index.html) answered for a missing file must not be stored as that file
  if (request.mode !== 'navigate' && type.includes('text/html') && !/\.html?$/i.test(url.pathname)) return;
  const copy = res.clone();
  // read the copy completely before storing (storing a live network stream can stall on HTTP/2 hosts)
  copy.blob()
    .then((body) => caches.open(CACHE).then((c) => c.put(keyOf(url), new Response(body, { status: 200, headers: copy.headers }))))
    .catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;           // leave other sites alone
  if (url.pathname === '/offline-manifest.json' || url.pathname === '/sw.js') return; // always from network
  if (request.headers.get('X-HFC-Offline')) return;            // the download manager wants the network copy
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
  } else {
    event.respondWith(handleAsset(request));
  }
});
