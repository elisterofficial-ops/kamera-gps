// Kamera: pratonton langsung dengan cop, ambil gambar, betulkan orientasi.

import { $, iOS, TETAPAN_IZIN } from './ui.js';
import { gps, tetapan, ikutTetap } from './keadaan.js';
import { lukisCop, saizPeta } from './cop.js';
import { petaKecil } from './peta.js';
import { kanvas, putar, keBlob, buka } from './imej.js';

const video = $('#video');
const lapisan = $('#lapisan');
const bingkai = $('#kam-bingkai');

let strim = null, trek = null, ic = null;
let arah = localStorage.getItem('kgps-arah') || 'environment';
let lampuOn = false;
let tLapisan = null;

// ---------- orientasi peranti (untuk telefon yang auto-rotate dimatikan) ----------
// Android: telefon tegak beri y ≈ +9.8. iPhone beri tanda terbalik (y ≈ -9.8).
// Tanda dikesan sendiri dari bacaan semasa telefon dipegang tegak (keadaan paling biasa).
let graviti = { x: 0, y: 9.8 };
let undiTanda = 0; // > 0 macam Android, < 0 terbalik
window.addEventListener('devicemotion', (e) => {
  const g = e.accelerationIncludingGravity;
  if (!g || g.x == null || g.y == null) return;
  if (Math.abs(g.y) > 7 && Math.abs(g.x) < 4) undiTanda = Math.max(-50, Math.min(50, undiTanda + (g.y > 0 ? 1 : -1)));
  const s = undiTanda ? Math.sign(undiTanda) : (iOS ? -1 : 1);
  graviti = { x: g.x * s, y: g.y * s };
});

/** iPhone perlu izin untuk sensor gerakan; mesti diminta semasa butang ditekan. */
let izinGerakDiminta = false;
export function mintaIzinGerak() {
  const D = window.DeviceMotionEvent;
  if (izinGerakDiminta || typeof D?.requestPermission !== 'function') return;
  izinGerakDiminta = true;
  D.requestPermission().catch(() => {});
}
function sudutPeranti() {
  const { x, y } = graviti;
  if (Math.abs(x) < 5 && Math.abs(y) < 5) return null; // telefon terbaring
  if (Math.abs(y) >= Math.abs(x)) return y >= 0 ? 0 : 180;
  return x > 0 ? 90 : 270;
}
function sudutSkrin() {
  const a = screen.orientation?.angle ?? window.orientation ?? 0;
  return ((a % 360) + 360) % 360;
}

// ---------- mula / henti ----------
export async function mulaKamera() {
  hentiKamera();
  $('#kam-mesej').hidden = true;
  if (!navigator.mediaDevices?.getUserMedia) {
    tunjukRalat('Pelayar ini tidak boleh buka kamera dalam app. Guna kamera telefon atau pilih dari galeri.');
    return false;
  }
  try {
    strim = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: arah }, width: { ideal: 1920 }, height: { ideal: 1440 }, aspectRatio: { ideal: 4 / 3 } },
    });
  } catch (e) {
    tunjukRalat(e.name === 'NotAllowedError'
      ? `Kebenaran kamera ditolak. Benarkan kamera dalam ${TETAPAN_IZIN}, kemudian tekan Cuba lagi.`
      : 'Kamera tidak dapat dibuka. Mungkin app lain sedang guna kamera.');
    return false;
  }
  trek = strim.getVideoTracks()[0];
  video.srcObject = strim;
  video.classList.toggle('cermin', arah === 'user');
  try { await video.play(); } catch { /* autoplay */ }
  if (!trek) return false; // dah keluar dari skrin kamera semasa menunggu
  ic = ('ImageCapture' in window) ? new ImageCapture(trek) : null;
  const cap = trek.getCapabilities?.() || {};
  $('#b-lampu').hidden = !cap.torch;
  lampuOn = false;
  $('#b-lampu').classList.remove('on');
  mulaLapisan();
  return true;
}

export function hentiKamera() {
  clearInterval(tLapisan);
  tLapisan = null;
  if (strim) strim.getTracks().forEach((t) => t.stop());
  strim = trek = ic = null;
  video.srcObject = null;
}

export const kameraHidup = () => !!strim;

function tunjukRalat(teks) {
  $('#kam-mesej-teks').textContent = teks;
  $('#kam-mesej').hidden = false;
}

export async function tukarKamera() {
  arah = arah === 'environment' ? 'user' : 'environment';
  localStorage.setItem('kgps-arah', arah);
  await mulaKamera();
}

export async function togolLampu() {
  if (!trek) return;
  lampuOn = !lampuOn;
  try {
    await trek.applyConstraints({ advanced: [{ torch: lampuOn }] });
    $('#b-lampu').classList.toggle('on', lampuOn);
  } catch { lampuOn = false; }
}

// ---------- pratonton cop ----------
let petaLapisan = { kunci: '', kanvas: null };

function rectVideo() {
  const vw = video.videoWidth, vh = video.videoHeight;
  const bw = bingkai.clientWidth, bh = bingkai.clientHeight;
  if (!vw || !vh) return null;
  const k = Math.min(bw / vw, bh / vh);
  const w = vw * k, h = vh * k;
  return { x: (bw - w) / 2, y: (bh - h) / 2, w, h };
}

export function dataSemasa() {
  const segar = gps.status === 'ada' && Date.now() - gps.masa < 300000;
  return ikutTetap({
    masa: Date.now(),
    lat: segar ? gps.lat : null,
    lon: segar ? gps.lon : null,
    ketepatan: segar ? gps.ketepatan : null,
    alamat: segar ? [...gps.alamat] : [],
    peta: tetapan.peta,
    saiz: tetapan.saiz,
    cop: true,
  });
}

export function lukisLapisan() {
  const r = rectVideo();
  if (!r) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(r.w * dpr), H = Math.round(r.h * dpr);
  Object.assign(lapisan.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  if (lapisan.width !== W || lapisan.height !== H) { lapisan.width = W; lapisan.height = H; }
  const ctx = lapisan.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const data = dataSemasa();
  let peta = null;
  if (data.peta && Number.isFinite(data.lat)) {
    const s = saizPeta(W, H, data);
    const kunci = `${data.lat.toFixed(4)},${data.lon.toFixed(4)},${s}`;
    if (petaLapisan.kunci === kunci) peta = petaLapisan.kanvas;
    else {
      petaLapisan = { kunci, kanvas: petaLapisan.kanvas };
      peta = petaLapisan.kanvas;
      petaKecil(data.lat, data.lon, s).then((c) => {
        if (petaLapisan.kunci === kunci && c) { petaLapisan.kanvas = c; lukisLapisan(); }
      });
      // Muat awal peta saiz gambar penuh (12 MP) supaya simpan lebih cepat.
      petaKecil(data.lat, data.lon, saizPeta(4032, 3024, data)).catch(() => {});
    }
  }
  lukisCop(ctx, 0, 0, W, H, data, peta);
}

function mulaLapisan() {
  clearInterval(tLapisan);
  const sekali = () => lukisLapisan();
  video.addEventListener('loadedmetadata', sekali, { once: true });
  tLapisan = setInterval(lukisLapisan, 1000);
  lukisLapisan();
}
window.addEventListener('resize', () => { if (strim) setTimeout(lukisLapisan, 150); });

// ---------- tangkap ----------
function ambilBingkai() {
  const c = kanvas(video.videoWidth, video.videoHeight);
  c.getContext('2d').drawImage(video, 0, 0);
  return c;
}

/** Ambil gambar. Pulangkan Blob JPEG gambar asal (tegak, tanpa cop). */
export async function tangkap() {
  if (!strim) throw new Error('Kamera belum hidup');
  const videoTegak = video.videoHeight > video.videoWidth;
  const sp = sudutPeranti(), ss = sudutSkrin();
  let sumber = null;

  if (ic) {
    try {
      let tetap = {};
      try {
        const k = await ic.getPhotoCapabilities();
        if (k.imageWidth?.max) tetap = { imageWidth: Math.min(k.imageWidth.max, 4032) };
        if (lampuOn && k.fillLightMode?.includes('flash')) tetap.fillLightMode = 'flash';
      } catch { /* tiada maklumat */ }
      const blob = await ic.takePhoto(tetap).catch(() => ic.takePhoto());
      let bm = await buka(blob, 4096);
      // Sesetengah telefon pulangkan gambar ikut sensor (baring); samakan dengan pratonton.
      if ((bm.height > bm.width) !== videoTegak && bm.width !== bm.height) {
        bm = putar(bm, arah === 'user' ? 270 : 90);
      }
      sumber = bm;
    } catch { sumber = null; }
  }
  if (!sumber) sumber = ambilBingkai();

  // Auto-rotate dimatikan tetapi telefon dipegang melintang: putar gambar.
  if (sp != null && ss === 0 && sp !== 0) {
    const pusing = arah === 'user' ? (sp - ss + 360) % 360 : (ss - sp + 360) % 360;
    sumber = putar(sumber, pusing);
  }

  const c = sumber instanceof HTMLCanvasElement ? sumber : (() => {
    const k = kanvas(sumber.width, sumber.height);
    k.getContext('2d').drawImage(sumber, 0, 0);
    return k;
  })();
  return keBlob(c, 0.93);
}
