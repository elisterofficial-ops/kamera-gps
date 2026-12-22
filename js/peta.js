// Peta kecil satelit (Esri World Imagery + jalan) untuk cop gambar.

export const TILE_SATELIT =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const TILE_JALAN =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}';
export const TILE_NAMA =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';

// Lebar kawasan dalam peta kecil (meter), lebih kurang sama dengan contoh.
const LEBAR_METER = 800;

const cacheImej = new Map();

function urlTile(templat, z, x, y) {
  return templat.replace('{z}', z).replace('{x}', x).replace('{y}', y);
}

function muatImej(url, tamat = 6000) {
  if (cacheImej.has(url)) return cacheImej.get(url);
  const p = new Promise((ok, gagal) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = setTimeout(() => { img.src = ''; gagal(new Error('tamat masa')); }, tamat);
    img.onload = () => { clearTimeout(t); ok(img); };
    img.onerror = () => { clearTimeout(t); gagal(new Error('gagal muat')); };
    img.src = url;
  });
  p.catch(() => cacheImej.delete(url));
  cacheImej.set(url, p);
  if (cacheImej.size > 300) cacheImej.delete(cacheImej.keys().next().value);
  return p;
}

function piksel(lat, lon, z) {
  const n = 256 * 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lon + 180) / 360) * n,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n,
  };
}

/** Meter per piksel pada zoom z. */
function mpp(lat, z) {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
}

const cachePeta = new Map();

/**
 * Lukis peta kecil segi empat sama. Pulangkan canvas, atau null kalau tiada
 * satu pun tile satelit dapat dimuat (contohnya tiada line).
 */
export function petaKecil(lat, lon, saiz) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || saiz < 8) return Promise.resolve(null);
  saiz = Math.round(saiz);
  const kunci = `${lat.toFixed(5)},${lon.toFixed(5)},${saiz}`;
  if (cachePeta.has(kunci)) return cachePeta.get(kunci);
  const p = lukisPeta(lat, lon, saiz);
  cachePeta.set(kunci, p);
  p.then((c) => { if (!c) cachePeta.delete(kunci); }, () => cachePeta.delete(kunci));
  if (cachePeta.size > 40) cachePeta.delete(cachePeta.keys().next().value);
  return p;
}

async function lukisPeta(lat, lon, saiz) {
  // Pilih zoom supaya tile dilukis lebih kurang 1:1 (tulisan jalan tak kabur).
  const zIdeal = Math.log2((156543.03392 * Math.cos((lat * Math.PI) / 180) * saiz) / LEBAR_METER);
  const z = Math.max(12, Math.min(18, Math.round(zIdeal)));
  const lebarPx = LEBAR_METER / mpp(lat, z); // lebar kawasan dalam piksel tile
  const skala = saiz / lebarPx;
  const c = piksel(lat, lon, z);
  const x0 = c.x - lebarPx / 2, y0 = c.y - lebarPx / 2;
  const tx0 = Math.floor(x0 / 256), tx1 = Math.floor((x0 + lebarPx) / 256);
  const ty0 = Math.floor(y0 / 256), ty1 = Math.floor((y0 + lebarPx) / 256);
  const n = 2 ** z;

  const kanvas = document.createElement('canvas');
  kanvas.width = kanvas.height = saiz;
  const ctx = kanvas.getContext('2d');
  ctx.fillStyle = '#3b4a3a';
  ctx.fillRect(0, 0, saiz, saiz);
  ctx.imageSmoothingQuality = 'high';

  const senarai = [];
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (ty < 0 || ty >= n) continue;
      const xw = ((tx % n) + n) % n;
      senarai.push({ tx, ty, xw });
    }
  }

  let adaSatelit = 0;
  for (const lapisan of [TILE_SATELIT, TILE_JALAN, TILE_NAMA]) {
    const hasil = await Promise.allSettled(
      senarai.map((t) => muatImej(urlTile(lapisan, z, t.xw, t.ty))));
    hasil.forEach((h, i) => {
      if (h.status !== 'fulfilled') return;
      const t = senarai[i];
      const dx = (t.tx * 256 - x0) * skala, dy = (t.ty * 256 - y0) * skala;
      ctx.drawImage(h.value, dx, dy, 256 * skala + 0.5, 256 * skala + 0.5);
      if (lapisan === TILE_SATELIT) adaSatelit++;
    });
    if (lapisan === TILE_SATELIT && !adaSatelit) return null;
  }

  lukisPin(ctx, saiz / 2, saiz / 2, saiz * 0.075);

  // Atribusi kecil (syarat penggunaan peta Esri).
  const f = Math.max(7, saiz * 0.045);
  ctx.font = `500 ${f}px Roboto, Arial, sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('© Esri', saiz - f * 0.4, saiz - f * 0.2);
  return kanvas;
}

/** Pin merah gaya peta; hujung pin tepat pada (x, y). */
export function lukisPin(ctx, x, y, r) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = r * 0.5;
  ctx.shadowOffsetY = r * 0.15;
  const cy = y - r * 1.9;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x - r * 0.35, y - r * 0.6, x - r, cy + r * 0.55, x - r, cy);
  ctx.arc(x, cy, r, Math.PI, 0);
  ctx.bezierCurveTo(x + r, cy + r * 0.55, x + r * 0.35, y - r * 0.6, x, y);
  ctx.closePath();
  ctx.fillStyle = '#e53935';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.beginPath();
  ctx.arc(x, cy, r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.restore();
}
