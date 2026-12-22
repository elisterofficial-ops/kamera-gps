// Service worker: app boleh dibuka tanpa line, dan tile peta yang pernah dilihat disimpan.

const VERSI = 'kgps-1.1.0';
const TILE = 'kgps-tile';
const FAIL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/nav.js', 'js/ui.js', 'js/keadaan.js', 'js/kamera.js', 'js/edit.js',
  'js/gambar.js', 'js/report.js', 'js/petapilih.js', 'js/potong.js', 'js/simpanan.js', 'js/imej.js',
  'js/cop.js', 'js/peta.js', 'js/alamat.js', 'js/format.js', 'js/exif.js', 'js/db.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSI)
    .then((c) => c.addAll(FAIL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(
    k.filter((n) => n !== VERSI && n !== TILE).map((n) => caches.delete(n)),
  )).then(() => self.clients.claim()));
});

async function tile(req) {
  const c = await caches.open(TILE);
  const ada = await c.match(req);
  if (ada) return ada;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') {
    c.put(req, r.clone());
    c.keys().then((k) => { if (k.length > 800) k.slice(0, k.length - 800).forEach((x) => c.delete(x)); });
  }
  return r;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'server.arcgisonline.com') { e.respondWith(tile(req)); return; }
  if (url.origin !== location.origin) return;
  // Fail app: guna salinan simpanan dulu, kemas kini di belakang.
  e.respondWith(caches.open(VERSI).then(async (c) => {
    const ada = await c.match(req, { ignoreSearch: true });
    const baru = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
    if (ada) { e.waitUntil(baru); return ada; }
    const r = await baru;
    return r || (req.mode === 'navigate' ? c.match('index.html') : Response.error());
  }));
});
