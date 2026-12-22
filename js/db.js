// Simpanan dalam telefon (IndexedDB).
// - 'asal': gambar asal (bait), ditulis SEKALI sahaja semasa gambar dibuat.
// - 'gambar': data cop + gambar kecil (disimpan sebagai bait, bukan Blob).
// - 'report': report lama.
// Safari iPhone tak boleh simpan Blob langsung dalam mod Private, dan boleh hilangkan Blob
// yang disimpan semula. Jadi semua gambar disimpan sebagai bait (ArrayBuffer), bukan Blob.

const NAMA = 'kamera-gps';
const VERSI_DB = 2;
let dbP = null;

function buka() {
  if (dbP) return dbP;
  dbP = new Promise((ok, gagal) => {
    const r = indexedDB.open(NAMA, VERSI_DB);
    r.onupgradeneeded = (e) => {
      const db = r.result;
      for (const s of ['gambar', 'report', 'asal']) {
        if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      }
      // Versi 1 simpan gambar asal dalam rekod gambar: pindahkan ke stor 'asal'.
      if (e.oldVersion >= 1 && e.oldVersion < 2) {
        const tx = r.transaction;
        const sAsal = tx.objectStore('asal');
        tx.objectStore('gambar').openCursor().onsuccess = (ev) => {
          const c = ev.target.result;
          if (!c) return;
          const rec = c.value;
          if (rec.asal instanceof Blob) {
            sAsal.put({ id: rec.id, blob: rec.asal });
            rec.saizAsal = rec.asal.size;
            delete rec.asal;
            c.update(rec);
          }
          c.continue();
        };
      }
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => { db.close(); dbP = null; };
      db.onclose = () => { dbP = null; };
      ok(db);
    };
    r.onerror = () => gagal(r.error || new Error('Simpanan telefon tidak dapat dibuka'));
    r.onblocked = () => gagal(new Error('Tutup tab lain app ini, kemudian buka semula.'));
  });
  dbP.catch(() => { dbP = null; }); // cuba buka semula pada operasi seterusnya
  return dbP;
}

/** Mula transaksi. iPhone boleh putuskan sambungan simpanan bila app di belakang: buka semula sekali. */
async function mulaTx(stor, mod) {
  const db = await buka();
  try {
    return db.transaction(stor, mod);
  } catch (e) {
    if (e.name !== 'InvalidStateError' && e.name !== 'UnknownError') throw e;
    dbP = null;
    return (await buka()).transaction(stor, mod);
  }
}

/** Jalankan kerja dalam satu transaksi. kerja(tx) boleh pulangkan request untuk hasil. */
async function urus(stor, mod, kerja) {
  const tx = await mulaTx(stor, mod);
  return new Promise((ok, gagal) => {
    let hasil;
    const req = kerja(tx);
    if (req) req.onsuccess = () => { hasil = req.result; };
    tx.oncomplete = () => ok(hasil);
    tx.onabort = () => gagal(tx.error || new Error('Simpanan penuh'));
  });
}

/** Sediakan rekod untuk disimpan: buang gambar asal, tukar gambar kecil ke bait. */
async function keRekod(stor, item) {
  const rec = { ...item };
  if (stor === 'gambar') delete rec.asal;
  delete rec.kecil; delete rec.kecilBuf; delete rec.kecilJenis;
  if (item.kecil instanceof Blob) {
    try {
      rec.kecilBuf = await item.kecil.arrayBuffer();
      rec.kecilJenis = item.kecil.type || 'image/jpeg';
    } catch { /* gambar kecil rosak: akan dijana semula */ }
  }
  return rec;
}

function dariRekod(rec) {
  if (!rec) return rec;
  if (rec.kecilBuf) rec.kecil = new Blob([rec.kecilBuf], { type: rec.kecilJenis || 'image/jpeg' });
  else if (!(rec.kecil instanceof Blob)) rec.kecil = null;
  delete rec.kecilBuf;
  delete rec.kecilJenis;
  return rec;
}

export const idBaru = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export async function simpan(stor, item) {
  const rec = await keRekod(stor, item);
  return urus(stor, 'readwrite', (tx) => tx.objectStore(stor).put(rec));
}

/** Simpan gambar baharu bersama gambar asalnya (sekali sahaja). */
export async function simpanBaru(item, asal) {
  const rec = await keRekod('gambar', item);
  const buf = await asal.arrayBuffer();
  return urus(['gambar', 'asal'], 'readwrite', (tx) => {
    tx.objectStore('asal').put({ id: item.id, buf, jenis: asal.type || 'image/jpeg' });
    tx.objectStore('gambar').put(rec);
  });
}

/** Gambar asal (Blob) untuk id, atau null. */
export async function ambilAsal(id) {
  const r = await urus('asal', 'readonly', (tx) => tx.objectStore('asal').get(id));
  if (r?.buf) return new Blob([r.buf], { type: r.jenis });
  return r?.blob || null; // rekod sebelum v1.2.0
}

export async function ambil(stor, id) {
  return dariRekod(await urus(stor, 'readonly', (tx) => tx.objectStore(stor).get(id)));
}

export function padam(stor, id) {
  const stor2 = stor === 'gambar' ? ['gambar', 'asal'] : [stor];
  return urus(stor2, 'readwrite', (tx) => { stor2.forEach((s) => tx.objectStore(s).delete(id)); });
}

export async function semua(stor) {
  const r = await urus(stor, 'readonly', (tx) => tx.objectStore(stor).getAll());
  return (r || []).map(dariRekod).sort((a, b) => b.dibuat - a.dibuat);
}
