// Lukis cop GPS pada gambar: peta kecil di kiri bawah, teks putih di kanan bawah.
// Ukuran ikut contoh gambar pengguna (sisi pendek 1538 px: huruf ~46 px, peta ~338 px).

import { tarikhCop, koordinatCop } from './format.js';

export const FON = 'Roboto, "Segoe UI", Arial, sans-serif';

/** Kelegapan peta kecil (0 = hilang, 1 = penuh). */
export const LEGAP_PETA = 0.6;

/** Saiz peta kecil (px) untuk kawasan w x h. */
export function saizPeta(w, h, data) {
  return Math.round(Math.min(w, h) * 0.22 * (data.saiz || 1));
}

export function barisCop(data) {
  return [
    Number.isFinite(data.masa) ? tarikhCop(data.masa) : '',
    koordinatCop(data.lat, data.lon),
    ...(data.alamat || []),
  ].map((s) => (s || '').trim()).filter(Boolean);
}

/**
 * Lukis cop dalam kawasan (x, y, w, h) pada ctx.
 * peta: canvas peta kecil (boleh null).
 */
export function lukisCop(ctx, x, y, w, h, data, peta) {
  if (data.cop === false) return;
  const s = Math.min(w, h);
  const k = data.saiz || 1;
  let fs = s * 0.03 * k;
  const kananM = s * 0.04, bawahM = s * 0.037;
  const petaS = data.peta !== false && peta ? saizPeta(w, h, data) : 0;
  const petaKiri = s * 0.026, petaBawah = s * 0.031;

  if (petaS) {
    // Peta separuh lutsinar (gambar di belakang nampak), ikut contoh pengguna.
    const px = x + petaKiri, py = y + h - petaBawah - petaS;
    ctx.save();
    ctx.globalAlpha = LEGAP_PETA;
    ctx.drawImage(peta, px, py, petaS, petaS);
    ctx.restore();
  }

  const baris = barisCop(data);
  if (!baris.length) return;

  // Kecilkan huruf kalau baris terpanjang melanggar peta.
  const ruang = w - kananM - (petaS ? petaKiri + petaS + s * 0.03 : s * 0.04);
  ctx.font = `700 ${fs}px ${FON}`;
  const lebar = Math.max(...baris.map((b) => ctx.measureText(b).width));
  if (lebar > ruang && ruang > 0) fs *= ruang / lebar;

  const lh = fs * 1.18;
  ctx.save();
  ctx.font = `700 ${fs}px ${FON}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = fs * 0.2;
  ctx.shadowOffsetX = fs * 0.03;
  ctx.shadowOffsetY = fs * 0.05;
  const kanan = x + w - kananM;
  const bawah = y + h - bawahM;
  baris.forEach((b, i) => {
    ctx.fillText(b, kanan, bawah - (baris.length - 1 - i) * lh);
  });
  ctx.restore();
}
