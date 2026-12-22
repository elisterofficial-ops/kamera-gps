// Skrin Potong gambar: bingkai tetap di tengah, gambar diseret dan dibesarkan di bawahnya.
// Hasil disimpan sebagai data.potong = { x, y, w, h } (pecahan 0..1 gambar asal),
// supaya cop tetap dilukis penuh selepas gambar dipotong.

import { $, $$, toast } from './ui.js';
import { db, bukaGambar, kemasGambar, tungguTulis } from './simpanan.js';
import { balik, daftar } from './nav.js';

const NISBAH = { '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9, '1:1': 1, '3:4': 3 / 4 };
const ZUM_MAKS = 6;

const pentas = $('#k-pentas');
const kanvas = $('#k-kanvas');
const bingkai = $('#k-bingkai');

let item = null, src = null, W = 1, H = 1;
let nisbah = 'asal', zum = 1, cx = 0.5, cy = 0.5;
let skala = 1; // piksel skrin per piksel gambar
const jari = new Map();

const had = (v, a, b) => Math.min(b, Math.max(a, v));
const nisbahPx = () => (nisbah === 'asal' ? W / H : NISBAH[nisbah]);

/** Kawasan potong (pecahan 0..1) untuk gambar W x H, R = nisbah lebar:tinggi bingkai. */
function kira(W, H, R, zum, cx, cy) {
  let wMaks, hMaks;
  if (W / H > R) { hMaks = H; wMaks = H * R; } else { wMaks = W; hMaks = W / R; }
  const w = wMaks / zum / W, h = hMaks / zum / H;
  return { x: had(cx - w / 2, 0, 1 - w), y: had(cy - h / 2, 0, 1 - h), w, h };
}

/** Kawasan potong ikut nisbah, zum dan pusat semasa. */
function kawasan() {
  const k = kira(W, H, nisbahPx(), zum, cx, cy);
  cx = k.x + k.w / 2; cy = k.y + k.h / 2;
  return k;
}

/** Potongan p (dari gambar lain) untuk gambar W x H: nisbah, besar dan kedudukan sama. */
export function potonganUntuk(p, W, H) {
  const { nisbah, zum } = p;
  const R = nisbah === 'asal' ? W / H : NISBAH[nisbah];
  return { ...kira(W, H, R, zum, p.x + p.w / 2, p.y + p.h / 2), nisbah, zum };
}

/** Id gambar yang baru dipotong (sekali ambil). */
let baruDipotong = null;
export function hasilPotong() {
  const id = baruDipotong;
  baruDipotong = null;
  return id;
}

function lukis() {
  if (!src) return;
  const k = kawasan();
  const pw = pentas.clientWidth, ph = pentas.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (kanvas.width !== Math.round(pw * dpr) || kanvas.height !== Math.round(ph * dpr)) {
    kanvas.width = Math.round(pw * dpr); kanvas.height = Math.round(ph * dpr);
  }
  const R = nisbahPx(), m = 18;
  const Fw = Math.min(pw - 2 * m, (ph - 2 * m) * R), Fh = Fw / R;
  const Fx = (pw - Fw) / 2, Fy = (ph - Fh) / 2;
  skala = Fw / (k.w * W);
  const ctx = kanvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, pw, ph);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, Fx - k.x * W * skala, Fy - k.y * H * skala, W * skala, H * skala);
  Object.assign(bingkai.style, { left: `${Fx}px`, top: `${Fy}px`, width: `${Fw}px`, height: `${Fh}px` });
  $('#k-zum').value = String(zum);
  $$('#k-nisbah button').forEach((b) => b.classList.toggle('pilih', b.dataset.nisbah === nisbah));
}

// Lukis pada bingkai seterusnya (dengan pemasa sandaran kalau animasi digantung).
let dijadual = false;
function lukisNanti() {
  if (dijadual) return;
  dijadual = true;
  const jalan = () => { if (!dijadual) return; dijadual = false; lukis(); };
  requestAnimationFrame(jalan);
  setTimeout(jalan, 60);
}

function alih(dx, dy) {
  cx -= dx / (W * skala);
  cy -= dy / (H * skala);
  lukisNanti();
}

function setZum(z) {
  zum = had(z, 1, ZUM_MAKS);
  lukisNanti();
}

daftar('potong', {
  async buka([id]) {
    item = null; src = null;
    await tungguTulis();
    const it = id && await db.ambil('gambar', id);
    if (!it) { toast('Gambar tidak dijumpai.'); balik(); return; }
    item = it;
    const p = item.data.potong;
    nisbah = p?.nisbah && (p.nisbah === 'asal' || NISBAH[p.nisbah]) ? p.nisbah : 'asal';
    zum = p?.zum || 1;
    cx = p ? p.x + p.w / 2 : 0.5;
    cy = p ? p.y + p.h / 2 : 0.5;
    try {
      src = await bukaGambar(item, 1600, false);
    } catch (e) {
      toast(`Gambar tidak dapat dibuka (${e.message || e.name}).`, { lama: 6000 });
      balik();
      return;
    }
    W = src.width; H = src.height;
    lukisNanti();
  },
  tutup() { item = null; src = null; jari.clear(); },
});

window.addEventListener('resize', () => { if (src) lukisNanti(); });

// ---------- sentuhan: seret dan cubit ----------
pentas.addEventListener('pointerdown', (e) => {
  pentas.setPointerCapture(e.pointerId);
  jari.set(e.pointerId, { x: e.clientX, y: e.clientY });
});

pentas.addEventListener('pointermove', (e) => {
  const lama = jari.get(e.pointerId);
  if (!lama) return;
  const baru = { x: e.clientX, y: e.clientY };
  if (jari.size === 1) {
    alih(baru.x - lama.x, baru.y - lama.y);
  } else if (jari.size === 2) {
    const [a, b] = [...jari.entries()].map(([id, p]) => (id === e.pointerId ? baru : p));
    const [a0, b0] = [...jari.values()];
    const jarak = Math.hypot(a.x - b.x, a.y - b.y);
    const jarak0 = Math.hypot(a0.x - b0.x, a0.y - b0.y);
    if (jarak0 > 0) setZum(zum * (jarak / jarak0));
    alih((a.x + b.x - a0.x - b0.x) / 2, (a.y + b.y - a0.y - b0.y) / 2);
  }
  jari.set(e.pointerId, baru);
});

const lepas = (e) => jari.delete(e.pointerId);
pentas.addEventListener('pointerup', lepas);
pentas.addEventListener('pointercancel', lepas);

pentas.addEventListener('wheel', (e) => {
  e.preventDefault();
  setZum(zum * Math.exp(-e.deltaY * 0.0015));
}, { passive: false });

// ---------- kawalan ----------
$('#k-zum').addEventListener('input', (e) => setZum(+e.target.value));

$$('#k-nisbah button').forEach((b) => b.addEventListener('click', () => {
  nisbah = b.dataset.nisbah;
  lukisNanti();
}));

$('#k-semula').addEventListener('click', () => {
  nisbah = 'asal'; zum = 1; cx = 0.5; cy = 0.5;
  lukisNanti();
});

$('#k-siap').addEventListener('click', async () => {
  if (!item) return;
  const k = kawasan();
  const tiadaPotong = nisbah === 'asal' && zum <= 1.001;
  item.data.potong = tiadaPotong ? null : { ...k, nisbah, zum };
  delete item.data.potongSalin;
  item.data.potongTanda = true; // dipotong sendiri
  baruDipotong = item.id;
  await kemasGambar(item);
  balik();
});
