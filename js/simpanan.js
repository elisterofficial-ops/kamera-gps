// Operasi gambar: simpan asal dalam app, jana versi bercop, simpan ke galeri.

import * as db from './db.js';
import { buka, gambarBercop, gambarKecil, keBlob } from './imej.js';
import { tulisExif, bacaExif } from './exif.js';
import { namaFail } from './format.js';
import { keGaleri } from './ui.js';
import { cariAlamat } from './alamat.js';
import { lokasiTetap, ikutTetap } from './keadaan.js';

const cacheBuka = new Map(); // id+maks -> Promise<ImageBitmap | canvas>
const HAD_CACHE = 8; // cukup untuk report 6 gambar; kecil supaya iPhone tak kehabisan memori

/** Gambar asal (Blob): dalam memori kalau baru dibuat, kalau tidak dari stor 'asal'. */
export async function asalUntuk(item) {
  if (item.asal instanceof Blob) return item.asal;
  const b = await db.ambilAsal(item.id);
  if (!b) throw new Error('gambar asal tiada dalam simpanan');
  return b;
}

function lepas(b) {
  b?.close?.();
  if (b instanceof HTMLCanvasElement) { b.width = 0; b.height = 0; }
}

/**
 * Buka gambar asal (dikecilkan ke maks px). Kalau gambar dipotong, dibuka lebih besar
 * supaya bahagian yang tinggal masih tajam (ikutPotong = false untuk skrin potong).
 */
export function bukaGambar(item, maks, ikutPotong = true) {
  const p = ikutPotong && item.data?.potong;
  if (p && p.w > 0 && p.h > 0) maks = Math.min(4096, Math.round(maks / Math.max(p.w, p.h)));
  const k = `${item.id}:${maks}`;
  if (!cacheBuka.has(k)) {
    const p = asalUntuk(item).then((b) => buka(b, maks));
    p.catch(() => cacheBuka.delete(k));
    cacheBuka.set(k, p);
    if (cacheBuka.size > HAD_CACHE) {
      const [kunci, lama] = cacheBuka.entries().next().value;
      cacheBuka.delete(kunci);
      lama.then(lepas).catch(() => {});
    }
  }
  return cacheBuka.get(k);
}

export function lupakan(id) {
  for (const k of [...cacheBuka.keys()]) {
    if (k.startsWith(`${id}:`)) { cacheBuka.get(k).then(lepas).catch(() => {}); cacheBuka.delete(k); }
  }
}

/** Simpan gambar baharu dalam app. */
export async function gambarBaru(asal, data, sumber = 'kamera', tambahan = {}, denganKecil = true) {
  // item.asal hanya dalam memori; dalam simpanan gambar asal ada stor sendiri (ditulis sekali).
  const item = { id: db.idBaru(), dibuat: Date.now(), asal, saizAsal: asal.size, data, sumber, disimpan: false, ...tambahan };
  item.kecil = denganKecil ? await janaKecil(item).catch(() => null) : null;
  await db.simpanBaru(item, asal);
  return item;
}

export async function janaKecil(item) {
  const bm = await bukaGambar(item, 640);
  const { kanvas } = await gambarBercop(bm, item.data);
  return gambarKecil(kanvas, 360);
}

let tulis = Promise.resolve();
let jana = Promise.resolve(); // gambar kecil dijana satu persatu (jimat memori iPhone)

/** Tunggu semua simpanan edit selesai (sebelum baca semula dari simpanan). */
export const tungguTulis = () => tulis;

/**
 * Simpan data cop serta-merta. Gambar kecil dijana kemudian, dan hanya
 * ditulis kalau data belum diubah lagi (supaya edit baharu tidak ditindih).
 */
export function kemasGambar(item) {
  const salinan = { ...item, data: { ...item.data, alamat: [...(item.data.alamat || [])] } };
  const p = tulis.then(() => db.simpan('gambar', salinan));
  tulis = p.catch(() => {});
  jana = jana.then(() => p).then(async () => {
    const snap = JSON.stringify(salinan.data);
    const kecil = await janaKecil(salinan).catch(() => null);
    if (!kecil) return;
    tulis = tulis.then(async () => {
      const terkini = await db.ambil('gambar', salinan.id);
      if (terkini && JSON.stringify(terkini.data) === snap) {
        terkini.kecil = kecil;
        await db.simpan('gambar', terkini);
      }
    }).catch(() => {});
  }).catch(() => {});
  return p;
}

/** Sediakan JPEG saiz penuh bercop dengan EXIF (belum disimpan ke galeri). */
export async function janaPenuh(item, petaGanti = null) {
  const bm = await buka(await asalUntuk(item), 4096);
  const { kanvas, adaPeta } = await gambarBercop(bm, item.data, petaGanti);
  lepas(bm);
  let blob = await keBlob(kanvas, 0.92);
  blob = await tulisExif(blob, item.data).catch(() => blob);
  item.kecil = await gambarKecil(kanvas, 360).catch(() => item.kecil);
  kanvas.width = kanvas.height = 0; // lepaskan memori segera (penting di iPhone)
  await db.simpan('gambar', item);
  const perluPeta = item.data.cop !== false && item.data.peta !== false && Number.isFinite(item.data.lat);
  return { blob, nama: namaFail('KameraGPS', item.data.masa || Date.now()), adaPeta: adaPeta || !perluPeta };
}

/** Tandakan gambar dah masuk galeri telefon. */
export async function tandaDisimpan(item) {
  item.disimpan = true;
  const terkini = await db.ambil('gambar', item.id);
  if (terkini) { terkini.disimpan = true; await db.simpan('gambar', terkini); }
}

/** Sediakan gambar penuh dan simpan ke galeri. Pulangkan { adaPeta, hasil: 'disimpan' | 'batal' }. */
export async function simpanKeGaleri(item, petaGanti = null) {
  const j = await janaPenuh(item, petaGanti);
  const hasil = await keGaleri([j]);
  if (hasil === 'disimpan') await tandaDisimpan(item);
  return { adaPeta: j.adaPeta, hasil };
}

/** Id untuk n gambar yang dipilih serentak. Setiap gambar simpan senarai ini, ikut susunan. */
export function kumpulanBaru(n) {
  const kumpulan = Array.from({ length: n }, () => db.idBaru());
  return kumpulan.map((id) => ({ id, kumpulan }));
}

/**
 * Senarai id set gambar ini, ikut susunan. Gambar sebelum v1.3.1 tiada senarai:
 * gambar galeri yang dimasukkan berturut-turut dianggap satu set.
 */
export async function kumpulanUntuk(it) {
  if (it.kumpulan) return it.kumpulan;
  if (it.sumber !== 'galeri') return [it.id];
  const lama = (await db.semua('gambar')).filter((x) => x.sumber === 'galeri' && !x.kumpulan).reverse();
  const rapat = (i) => lama[i + 1].dibuat - lama[i].dibuat <= 15000;
  let a = lama.findIndex((x) => x.id === it.id), z = a;
  while (a > 0 && rapat(a - 1)) a--;
  while (z < lama.length - 1 && rapat(z)) z++;
  return lama.slice(a, z + 1).map((x) => x.id);
}

/**
 * Import gambar dari galeri. Baca masa dan GPS dari EXIF kalau ada.
 * Kalau lokasi tetap dihidupkan, semua gambar ikut lokasi itu.
 * gantiLokasi: { lat, lon, alamat } untuk gambar tanpa GPS.
 * tambahan: { id, kumpulan } dari kumpulanBaru().
 */
export async function importFail(fail, lalai, gantiLokasi, tambahan = {}) {
  const buf = await fail.arrayBuffer();
  const ex = bacaExif(buf);
  // Pastikan gambar boleh dibuka (HEIC tidak disokong Chrome).
  try {
    lepas(await buka(fail, 64));
  } catch {
    throw new Error('format tidak disokong. Kalau HEIC, tukar kamera telefon ke JPEG');
  }
  const nota = [];
  const data = { ...lalai, masa: ex.masa ?? fail.lastModified ?? Date.now(), alamat: [] };
  if (!ex.masa) nota.push('masa');
  if (lokasiTetap) {
    if (Number.isFinite(ex.lat)) data.lokasiAsal = { lat: ex.lat, lon: ex.lon, alamat: [] };
    ikutTetap(data);
  } else if (Number.isFinite(ex.lat)) {
    data.lat = ex.lat; data.lon = ex.lon;
    data.alamat = (await cariAlamat(ex.lat, ex.lon)) || [];
  } else if (gantiLokasi && Number.isFinite(gantiLokasi.lat)) {
    data.lat = gantiLokasi.lat; data.lon = gantiLokasi.lon;
    data.alamat = [...(gantiLokasi.alamat || [])];
    nota.push('lokasi');
  } else {
    data.lat = null; data.lon = null;
    nota.push('tiada-lokasi');
  }
  const jenis = fail.type || 'image/jpeg';
  const asal = new Blob([buf], { type: jenis });
  return gambarBaru(asal, data, 'galeri', { notaImport: nota, ...tambahan });
}

export { db };
