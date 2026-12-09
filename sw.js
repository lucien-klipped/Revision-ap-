// PaperPad offline cache.
// - Libraries from the CDN are versioned and never change: cache-first, never refetched once cached.
// - The app's own files: serve the cached copy, refresh it in the background, but only replace it with a
//   genuine copy. A filtered network (e.g. a school web filter) can answer with a block page, a redirect
//   or an error instead; those are never cached, so the installed app keeps working from its own copy.
const CACHE = 'paperpad-v12';
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'vendor/perfect-freehand.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'
];
const CDN = 'https://cdnjs.cloudflare.com/';
const MARK = '<title>PaperPad</title>'; // a real copy of the app page contains this

/** A genuine copy: a direct, successful answer. The app page must be the real page (it has our title);
 *  any other file must not be an HTML page (filters answer with HTML block pages). */
const HTML = /text\/html/;
const isPage = url => !/\.(js|png|webmanifest|json)$/.test(new URL(url).pathname);
async function genuine(url, res) {
  if (!res || res.redirected || !res.ok) return false;
  if (res.type !== 'basic' && res.type !== 'cors') return false;
  const html = HTML.test(res.headers.get('content-type') || '');
  if (isPage(url)) return html && (await res.clone().text()).includes(MARK);
  return !html;
}
async function keep(url, res) {
  if (await genuine(url, res)) await (await caches.open(CACHE)).put(url, res);
}

self.addEventListener('install', e => {
  e.waitUntil(Promise.all(ASSETS.map(u => {
    const abs = new URL(u, self.location).href;
    return fetch(abs, abs.startsWith(CDN) ? {mode: 'cors'} : {cache: 'no-cache'}).then(res => keep(abs, res)).catch(() => {});
  })));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  // Carry good copies across from older caches (so an update fetched on a filtered network loses nothing).
  e.waitUntil(caches.keys().then(async ks => {
    const now = await caches.open(CACHE);
    for (const k of ks.filter(k => k !== CACHE)) {
      const old = await caches.open(k);
      for (const req of await old.keys()) if (!(await now.match(req))) await now.put(req, await old.match(req));
      await caches.delete(k);
    }
  }));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const cdn = req.url.startsWith(CDN);
  if (!cdn && new URL(req.url).origin !== self.location.origin) return;
  const key = cdn ? req.url : new URL(req.url).origin + new URL(req.url).pathname; // ignore ?query on app files
  e.respondWith(caches.match(key).then(hit => {
    if (hit && cdn) return hit; // versioned library: never refetch
    const net = fetch(req).then(async res => {
      const ok = await genuine(key, res);
      if (ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); return res; }
      return hit || res; // a block page or error: keep using the saved app
    }).catch(() => hit || caches.match(new URL('./', self.location).href));
    return hit || net;
  }));
});
