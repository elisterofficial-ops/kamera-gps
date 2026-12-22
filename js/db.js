// Simpanan dalam telefon (IndexedDB).
// - 'asal': gambar asal (Blob), ditulis SEKALI sahaja semasa gambar dibuat.
// - 'gambar': data cop + gambar kecil (disimpan sebagai bait, bukan Blob).
// - 'report': report lama.
// Safari iPhone boleh hilangkan Blob yang dibaca dari simpanan lalu disimpan semula,
// jadi Blob tidak pernah ditulis semula: gambar asal ada stor sendiri, gambar kecil jadi bait.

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
      ok(db);
    };
    r.onerror = () => gagal(r.error);
    r.onblocked = () => gagal(new Error('Tutup tab lain app ini, kemudian buka semula.'));
  });
  return dbP;
}

/** Jalankan kerja dalam satu transaksi. kerja(tx) boleh pulangkan request untuk hasil. */
async function urus(stor, mod, kerja) {
  const db = await buka();
  return new Promise((ok, gagal) => {
    const tx = db.transaction(stor, mod);
    let hasil;
    const req = kerja(tx);
    if (req) req.onsuccess = () => { hasil = req.result; };
    tx.oncomplete = () => ok(hasil);
    tx.onerror = () => gagal(tx.error);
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
  return urus(['gambar', 'asal'], 'readwrite', (tx) => {
    tx.objectStore('asal').put({ id: item.id, blob: asal });
    tx.objectStore('gambar').put(rec);
  });
}

/** Gambar asal (Blob) untuk id, atau null. */
export async function ambilAsal(id) {
  const r = await urus('asal', 'readonly', (tx) => tx.objectStore('asal').get(id));
  return r?.blob || null;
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
