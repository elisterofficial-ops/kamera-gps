// Cari alamat dari koordinat (OpenStreetMap Nominatim), dengan cache dalam telefon.
// Syarat Nominatim: paling banyak 1 permintaan sesaat, dan simpan hasil dalam cache.

import { barisAlamat, jarakMeter } from './format.js';

const KUNCI_CACHE = 'kgps-alamat-v1';
let cache = [];
try { cache = JSON.parse(localStorage.getItem(KUNCI_CACHE) || '[]'); } catch { cache = []; }

let giliran = Promise.resolve();
let terakhir = 0;

function simpanCache() {
  cache = cache.slice(-300);
  try { localStorage.setItem(KUNCI_CACHE, JSON.stringify(cache)); } catch { /* penuh */ }
}

/** Alamat dalam cache dalam lingkungan 25 m, kalau ada. */
export function alamatCache(lat, lon) {
  let terbaik = null, jarak = 25;
  for (const c of cache) {
    const d = jarakMeter(lat, lon, c.lat, c.lon);
    if (d <= jarak) { jarak = d; terbaik = c; }
  }
  return terbaik ? terbaik.baris : null;
}

/** Pulangkan 3 baris alamat, atau null kalau gagal (tiada line). */
export function cariAlamat(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return Promise.resolve(null);
  const ada = alamatCache(lat, lon);
  if (ada) return Promise.resolve(ada);
  const kerja = giliran.then(async () => {
    const lagi = alamatCache(lat, lon);
    if (lagi) return lagi;
    const tunggu = terakhir + 1100 - Date.now();
    if (tunggu > 0) await new Promise((r) => setTimeout(r, tunggu));
    terakhir = Date.now();
    const url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18' +
      `&addressdetails=1&accept-language=ms&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) return null;
      const d = await r.json();
      const baris = barisAlamat(d.address);
      if (!baris.length) return null;
      cache.push({ lat, lon, baris });
      simpanCache();
      return baris;
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  });
  giliran = kerja.catch(() => null);
  return kerja;
}

/** Cari tempat ikut nama (untuk skrin pilih lokasi). */
export async function cariTempat(teks) {
  const tunggu = terakhir + 1100 - Date.now();
  if (tunggu > 0) await new Promise((r) => setTimeout(r, tunggu));
  terakhir = Date.now();
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6' +
    `&countrycodes=my&accept-language=ms&q=${encodeURIComponent(teks)}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('Carian gagal');
  const d = await r.json();
  return d.map((x) => ({ nama: x.display_name, lat: +x.lat, lon: +x.lon }));
}
