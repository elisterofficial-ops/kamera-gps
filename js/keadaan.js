// Keadaan bersama: tetapan, GPS semasa dan senarai gambar untuk report.

import { cariAlamat, alamatCache } from './alamat.js';
import { jarakMeter } from './format.js';

export const VERSI = '1.3.1';

// ---------- Tetapan ----------
const LALAI = { selepas: 'terus', peta: true, saiz: 1 };
export const tetapan = { ...LALAI };
try { Object.assign(tetapan, JSON.parse(localStorage.getItem('kgps-tetapan') || '{}')); } catch { /* */ }
export function simpanTetapan() {
  localStorage.setItem('kgps-tetapan', JSON.stringify(tetapan));
}

// ---------- Senarai gambar untuk report (ikut susunan) ----------
export let tray = [];
try { tray = JSON.parse(localStorage.getItem('kgps-tray') || '[]'); } catch { tray = []; }
const pendengarTray = new Set();
export function setTray(baru) {
  tray = [...new Set(baru)].slice(0, 6);
  localStorage.setItem('kgps-tray', JSON.stringify(tray));
  pendengarTray.forEach((f) => f(tray));
}
export const dalamTray = (id) => tray.includes(id);
export function togolTray(id, mahu = !dalamTray(id)) {
  if (mahu && !dalamTray(id)) {
    if (tray.length >= 6) return false;
    setTray([...tray, id]);
  } else if (!mahu) {
    setTray(tray.filter((x) => x !== id));
  }
  return true;
}
export const bilaTrayBerubah = (f) => pendengarTray.add(f);

// ---------- Teks report (draf) ----------
export const teksDraf = {
  get: () => localStorage.getItem('kgps-teks') || '',
  set: (t) => localStorage.setItem('kgps-teks', t),
};

// ---------- GPS ----------
export const gps = { lat: null, lon: null, ketepatan: null, masa: 0, status: 'cari', alamat: [] };
const pendengarGps = new Set();
export const bilaGpsBerubah = (f) => pendengarGps.add(f);
const maklum = () => pendengarGps.forEach((f) => f(gps));

let titikAlamat = null, sedangCari = false, idWatch = null;

async function kemasAlamat() {
  if (sedangCari || !Number.isFinite(gps.lat)) return;
  if (titikAlamat && jarakMeter(gps.lat, gps.lon, titikAlamat.lat, titikAlamat.lon) < 25 && gps.alamat.length) return;
  const cache = alamatCache(gps.lat, gps.lon);
  if (cache) { gps.alamat = cache; titikAlamat = { lat: gps.lat, lon: gps.lon }; maklum(); return; }
  sedangCari = true;
  const t = { lat: gps.lat, lon: gps.lon };
  const baris = await cariAlamat(t.lat, t.lon);
  sedangCari = false;
  if (baris) { gps.alamat = baris; titikAlamat = t; maklum(); }
}

export function mulaGps() {
  if (!('geolocation' in navigator)) { gps.status = 'tiada'; maklum(); return; }
  if (idWatch != null) return;
  idWatch = navigator.geolocation.watchPosition((p) => {
    gps.lat = p.coords.latitude;
    gps.lon = p.coords.longitude;
    gps.ketepatan = p.coords.accuracy;
    gps.masa = Date.now();
    gps.status = 'ada';
    maklum();
    kemasAlamat();
  }, (e) => {
    if (e.code === 1) { gps.status = 'tolak'; navigator.geolocation.clearWatch(idWatch); idWatch = null; }
    else if (gps.status !== 'ada') gps.status = 'cari';
    maklum();
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}

// ---------- Lokasi tetap ----------
// Pengguna tanda lokasi atas peta sekali; semua gambar seterusnya (kamera dan galeri) ikut
// lokasi itu sampai pengguna pilih guna GPS semula.
// { lat, lon, alamat: [baris] | null (null = alamat belum dapat), hari: tarikh terakhir disahkan }
const KUNCI_TETAP = 'kgps-lokasi-tetap';
export let lokasiTetap = null;
try { lokasiTetap = JSON.parse(localStorage.getItem(KUNCI_TETAP) || 'null'); } catch { lokasiTetap = null; }
if (!Number.isFinite(lokasiTetap?.lat) || !Number.isFinite(lokasiTetap?.lon)) lokasiTetap = null;
const pendengarTetap = new Set();
export const bilaTetapBerubah = (f) => pendengarTetap.add(f);

export function setLokasiTetap(lat, lon, alamat = null) {
  lokasiTetap = { lat: +lat.toFixed(6), lon: +lon.toFixed(6), alamat: alamat ? [...alamat] : null, hari: new Date().toDateString() };
  localStorage.setItem(KUNCI_TETAP, JSON.stringify(lokasiTetap));
  pendengarTetap.forEach((f) => f());
}
export function buangLokasiTetap() {
  lokasiTetap = null;
  localStorage.removeItem(KUNCI_TETAP);
  pendengarTetap.forEach((f) => f());
}
export const samaTetap = (lat, lon) => !!lokasiTetap && Number.isFinite(lat) && Number.isFinite(lon)
  && Math.abs(lokasiTetap.lat - lat) < 1.5e-6 && Math.abs(lokasiTetap.lon - lon) < 1.5e-6;

/** Letak lokasi tetap dalam data cop. Lokasi asal gambar (kalau ada) disimpan supaya boleh dikembalikan. */
export function ikutTetap(data) {
  if (!lokasiTetap) return data;
  if (!data.disalin && !data.lokasiAsal && Number.isFinite(data.lat) && !samaTetap(data.lat, data.lon)) {
    data.lokasiAsal = { lat: data.lat, lon: data.lon, alamat: [...(data.alamat || [])] };
  }
  data.lat = lokasiTetap.lat;
  data.lon = lokasiTetap.lon;
  data.alamat = [...(lokasiTetap.alamat || [])];
  data.ketepatan = null;
  data.disalin = true;
  delete data.ditanda;
  return data;
}

/** Alamat untuk gambar yang baru diambil, tunggu sekejap kalau belum ada. */
export async function alamatUntuk(data, tunggu = 3000) {
  if (data.alamat.length || !Number.isFinite(data.lat)) return data.alamat;
  if (data.disalin && lokasiTetap?.alamat) return data.alamat; // sengaja dikosongkan
  const baris = await Promise.race([cariAlamat(data.lat, data.lon), new Promise((r) => setTimeout(() => r(null), tunggu))]);
  if (baris && samaTetap(data.lat, data.lon) && !lokasiTetap.alamat) setLokasiTetap(data.lat, data.lon, baris);
  return baris || data.alamat;
}

/** GPS dianggap segar kalau dikemas kini dalam 2 minit. */
export const gpsSegar = () => gps.status === 'ada' && Date.now() - gps.masa < 120000;
