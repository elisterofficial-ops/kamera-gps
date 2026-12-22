// Operasi gambar: simpan asal dalam app, jana versi bercop, simpan ke galeri.

import * as db from './db.js';
import { buka, gambarBercop, gambarKecil, keBlob } from './imej.js';
import { tulisExif, bacaExif } from './exif.js';
import { namaFail } from './format.js';
import { muatTurun } from './ui.js';
import { cariAlamat } from './alamat.js';

const cacheBuka = new Map(); // id+maks -> Promise<ImageBitmap>

export function bukaGambar(item, maks) {
  const k = `${item.id}:${maks}`;
  if (!cacheBuka.has(k)) {
    const p = buka(item.asal, maks);
    p.catch(() => cacheBuka.delete(k));
    cacheBuka.set(k, p);
    if (cacheBuka.size > 16) {
      const [kunci, lama] = cacheBuka.entries().next().value;
      cacheBuka.delete(kunci);
      lama.then((b) => b.close?.()).catch(() => {});
    }
  }
  return cacheBuka.get(k);
}

export function lupakan(id) {
  for (const k of [...cacheBuka.keys()]) if (k.startsWith(`${id}:`)) cacheBuka.delete(k);
}

/** Simpan gambar baharu dalam app. */
export async function gambarBaru(asal, data, sumber = 'kamera', tambahan = {}, denganKecil = true) {
  const item = { id: db.idBaru(), dibuat: Date.now(), asal, data, sumber, disimpan: false, ...tambahan };
  item.kecil = denganKecil ? await janaKecil(item).catch(() => null) : null;
  await db.simpan('gambar', item);
  return item;
}

export async function janaKecil(item) {
  const bm = await bukaGambar(item, 640);
  const { kanvas } = await gambarBercop(bm, item.data);
  return gambarKecil(kanvas, 360);
}

let tulis = Promise.resolve();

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
  p.then(async () => {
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

/** Jana JPEG saiz penuh bercop dengan EXIF, dan muat turun ke galeri. */
export async function simpanKeGaleri(item, petaGanti = null) {
  const bm = await buka(item.asal, 4096);
  const { kanvas, adaPeta } = await gambarBercop(bm, item.data, petaGanti);
  bm.close?.();
  let blob = await keBlob(kanvas, 0.92);
  blob = await tulisExif(blob, item.data).catch(() => blob);
  muatTurun(blob, namaFail('KameraGPS', item.data.masa || Date.now()));
  item.kecil = await gambarKecil(kanvas, 360).catch(() => item.kecil);
  item.disimpan = true;
  await db.simpan('gambar', item);
  const perluPeta = item.data.cop !== false && item.data.peta !== false && Number.isFinite(item.data.lat);
  return { adaPeta: adaPeta || !perluPeta };
}

/**
 * Import gambar dari galeri. Baca masa dan GPS dari EXIF kalau ada.
 * gantiLokasi: { lat, lon, alamat } untuk gambar tanpa GPS.
 */
export async function importFail(fail, lalai, gantiLokasi) {
  const buf = await fail.arrayBuffer();
  const ex = bacaExif(buf);
  // Pastikan gambar boleh dibuka (HEIC tidak disokong Chrome).
  const bm = await buka(fail, 64);
  bm.close?.();
  const nota = [];
  const data = { ...lalai, masa: ex.masa ?? fail.lastModified ?? Date.now(), alamat: [] };
  if (!ex.masa) nota.push('masa');
  if (Number.isFinite(ex.lat)) {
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
  return gambarBaru(asal, data, 'galeri', { notaImport: nota });
}

export { db };
