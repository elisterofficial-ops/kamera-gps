// Service worker: app boleh dibuka tanpa line, dan tile peta yang pernah dilihat disimpan.

const VERSI = 'kgps-1.3.0';
const TILE = 'kgps-tile';
const FAIL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/nav.js', 'js/ui.js', 'js/keadaan.js', 'js/kamera.js', 'js/edit.js',
  'js/gambar.js', 'js/report.js', 'js/petapilih.js', 'js/potong.js', 'js/simpanan.js', 'js/imej.js',
  'js/cop.js', 'js/peta.js', 'js/alamat.js', 'js/format.js', 'js/exif.js', 'js/db.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

// Halaman versi 1.1.2 ke bawah tak tahu minta versi baharu, jadi ambil alih dan muat semula terus.
const adaWarisan = (nama) => nama.some((n) => /^kgps-1\.[01]\.\d+$/.test(n));

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSI);
    await c.addAll(FAIL.map((u) => new Request(u, { cache: 'reload' })));
    if (adaWarisan(await caches.keys())) await self.skipWaiting();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'ambil-alih') self.skipWaiting(); });

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const lama = (await caches.keys()).filter((n) => n !== VERSI && n !== TILE);
    await Promise.all(lama.map((n) => caches.delete(n)));
    await self.clients.claim();
    if (!adaWarisan(lama)) return;
    // Jangan tunggu navigate di sini: halaman baharu hanya dilayan selepas activate selesai.
    const halaman = await self.clients.matchAll({ type: 'window' });
    halaman.forEach((h) => h.navigate(`./?sw=${VERSI}`).catch(() => {}));
  })());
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
  // Fail app: sentiasa dari simpanan versi ini, supaya fail lama dan baharu tak bercampur.
  e.respondWith(caches.open(VERSI).then(async (c) => {
    const ada = await c.match(req, { ignoreSearch: true });
    if (ada) return ada;
    try {
      return await fetch(req);
    } catch {
      return req.mode === 'navigate' ? c.match('index.html') : Response.error();
    }
  }));
});
