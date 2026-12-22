// Proses gambar: buka, lukis cop, gambar kecil dan susun report.

import { lukisCop, saizPeta, FON } from './cop.js';
import { petaKecil } from './peta.js';

/** Buka Blob gambar jadi ImageBitmap (ikut orientasi EXIF). maks = sisi terpanjang. */
export async function buka(blob, maks = 0) {
  let bm;
  try {
    bm = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    bm = await bukaImg(blob);
  }
  if (!maks || Math.max(bm.width, bm.height) <= maks) return bm;
  const k = maks / Math.max(bm.width, bm.height);
  const w = Math.round(bm.width * k), h = Math.round(bm.height * k);
  try {
    const kecil = await createImageBitmap(bm, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
    if (kecil.width !== w || kecil.height !== h) { kecil.close?.(); throw new Error('resize diabaikan'); }
    bm.close?.();
    return kecil;
  } catch {
    const c = kanvas(w, h);
    c.getContext('2d').drawImage(bm, 0, 0, w, h);
    bm.close?.();
    return c;
  }
}

function bukaImg(blob) {
  return new Promise((ok, gagal) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); gagal(new Error('Format gambar tidak disokong')); };
    img.src = url;
  });
}

export function kanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.round(w); c.height = Math.round(h);
  return c;
}

export const keBlob = (c, q = 0.92) => new Promise((ok, gagal) =>
  c.toBlob((b) => (b ? ok(b) : gagal(new Error('Gagal jana gambar'))), 'image/jpeg', q));

/** Putar gambar mengikut jam (90/180/270). */
export function putar(sumber, darjah) {
  darjah = ((darjah % 360) + 360) % 360;
  if (!darjah) return sumber;
  const w = sumber.width, h = sumber.height;
  const tegak = darjah === 90 || darjah === 270;
  const c = kanvas(tegak ? h : w, tegak ? w : h);
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((darjah * Math.PI) / 180);
  ctx.drawImage(sumber, -w / 2, -h / 2);
  return c;
}

/** Kawasan gambar selepas dipotong (piksel sumber). Tanpa potongan = seluruh gambar. */
export function kawasanPotong(sumber, potong) {
  const W = sumber.width, H = sumber.height;
  if (!potong || !(potong.w > 0) || !(potong.h > 0)) return { sx: 0, sy: 0, sw: W, sh: H };
  return { sx: potong.x * W, sy: potong.y * H, sw: potong.w * W, sh: potong.h * H };
}

/**
 * Lukis gambar (selepas dipotong) + cop. Pulangkan { kanvas, adaPeta }.
 * petaGanti: peta kecil untuk diguna kalau peta saiz penuh gagal dimuat.
 */
export async function gambarBercop(sumber, data, petaGanti = null) {
  const k = kawasanPotong(sumber, data.potong);
  const w = Math.max(1, Math.round(k.sw)), h = Math.max(1, Math.round(k.sh));
  const c = kanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sumber, k.sx, k.sy, k.sw, k.sh, 0, 0, w, h);
  let peta = null;
  if (data.cop !== false && data.peta !== false && Number.isFinite(data.lat)) {
    peta = await petaKecil(data.lat, data.lon, saizPeta(w, h, data)).catch(() => null);
    if (!peta) peta = petaGanti;
  }
  lukisCop(ctx, 0, 0, w, h, data, peta);
  return { kanvas: c, adaPeta: !!peta, peta };
}

/** Gambar kecil (JPEG) untuk senarai. */
export async function gambarKecil(sumber, maks = 360) {
  const k = maks / Math.max(sumber.width, sumber.height);
  const c = kanvas(sumber.width * Math.min(1, k), sumber.height * Math.min(1, k));
  c.getContext('2d').drawImage(sumber, 0, 0, c.width, c.height);
  return keBlob(c, 0.8);
}

// ---------- Report ----------

/** Pecah teks kepada baris yang muat dalam lebar (ikut perkataan, dan huruf kalau perlu). */
function balutTeks(ctx, teks, lebar) {
  const keluar = [];
  for (const perenggan of teks.replace(/\r/g, '').split('\n')) {
    if (!perenggan.trim()) { keluar.push(''); continue; }
    let baris = '';
    for (const kata of perenggan.split(/(\s+)/)) {
      if (!kata) continue;
      const cuba = baris + kata;
      if (ctx.measureText(cuba).width <= lebar) { baris = cuba; continue; }
      if (baris.trim()) keluar.push(baris.trimEnd());
      baris = kata.trimStart();
      // Perkataan terlalu panjang: potong ikut huruf.
      while (ctx.measureText(baris).width > lebar && baris.length > 1) {
        let n = baris.length - 1;
        while (n > 1 && ctx.measureText(baris.slice(0, n)).width > lebar) n--;
        keluar.push(baris.slice(0, n));
        baris = baris.slice(n);
      }
    }
    keluar.push(baris.trimEnd());
  }
  while (keluar.length && !keluar[keluar.length - 1]) keluar.pop();
  return keluar;
}

/**
 * Susun report segi empat: gambar bertindan di kiri, teks di kanan.
 * gambar: [{ sumber, data, peta: {kunci: canvas} }]. Pulangkan { kanvas, terpotong }.
 */
export async function lukisReport(gambar, teks, saiz = 2048) {
  const W = saiz, H = saiz;
  const c = kanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);

  const m = W * 0.008, sela = W * 0.008;
  const lebarKiri = W * 0.485;
  const n = gambar.length;

  if (n) {
    const tinggi = (H - 2 * m - (n - 1) * sela) / n;
    const peta = await Promise.all(gambar.map((g) => {
      const d = { ...g.data, saiz: (g.data.saiz || 1) * 1.15 };
      if (d.cop === false || d.peta === false || !Number.isFinite(d.lat)) return null;
      return petaKecil(d.lat, d.lon, saizPeta(lebarKiri, tinggi, d)).catch(() => null);
    }));
    gambar.forEach((g, i) => {
      const x = m, y = m + i * (tinggi + sela);
      const s = g.sumber;
      // Ikut potongan pengguna dulu, kemudian potong tengah ikut nisbah slot, baru letak cop.
      const k = kawasanPotong(s, g.data.potong);
      const nisbahSlot = lebarKiri / tinggi, nisbahG = k.sw / k.sh;
      let { sx, sy, sw, sh } = k;
      if (nisbahG > nisbahSlot) { sw = k.sh * nisbahSlot; sx = k.sx + (k.sw - sw) / 2; }
      else { sh = k.sw / nisbahSlot; sy = k.sy + (k.sh - sh) / 2; }
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, lebarKiri, tinggi);
      ctx.clip();
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(s, sx, sy, sw, sh, x, y, lebarKiri, tinggi);
      lukisCop(ctx, x, y, lebarKiri, tinggi, { ...g.data, saiz: (g.data.saiz || 1) * 1.15 }, peta[i]);
      ctx.restore();
    });
  }

  // Teks di kanan: kecilkan huruf sampai semua muat.
  const tx = (n ? lebarKiri + m : 0) + W * 0.022;
  const lebarTeks = W - tx - W * 0.022;
  const atas = W * 0.022, tinggiTeks = H - atas * 2;
  const bersih = (teks || '').trim();
  let terpotong = false;
  if (bersih) {
    let rendah = W * 0.012, tinggiF = W * 0.036, baris = [], fs = rendah;
    const ukur = (f) => { ctx.font = `500 ${f}px ${FON}`; return balutTeks(ctx, bersih, lebarTeks); };
    for (let i = 0; i < 14; i++) {
      const f = (rendah + tinggiF) / 2;
      const b = ukur(f);
      if (b.length * f * 1.3 <= tinggiTeks) { rendah = f; } else { tinggiF = f; }
    }
    fs = rendah;
    baris = ukur(fs);
    const lh = fs * 1.3;
    const muat = Math.floor(tinggiTeks / lh);
    if (baris.length > muat) { terpotong = true; baris = baris.slice(0, muat); }
    ctx.font = `500 ${fs}px ${FON}`;
    ctx.fillStyle = '#111';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    baris.forEach((b, i) => ctx.fillText(b, tx, atas + i * lh));
  }
  return { kanvas: c, terpotong };
}
