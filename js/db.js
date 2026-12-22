// Simpanan dalam telefon (IndexedDB): gambar asal + data cop, dan report.

const NAMA = 'kamera-gps';
let dbP = null;

function buka() {
  if (dbP) return dbP;
  dbP = new Promise((ok, gagal) => {
    const r = indexedDB.open(NAMA, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('gambar')) db.createObjectStore('gambar', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('report')) db.createObjectStore('report', { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => gagal(r.error);
  });
  return dbP;
}

async function urus(stor, mod, kerja) {
  const db = await buka();
  return new Promise((ok, gagal) => {
    const tx = db.transaction(stor, mod);
    const s = tx.objectStore(stor);
    let hasil;
    const req = kerja(s);
    if (req) req.onsuccess = () => { hasil = req.result; };
    tx.oncomplete = () => ok(hasil);
    tx.onerror = () => gagal(tx.error);
    tx.onabort = () => gagal(tx.error || new Error('Simpanan penuh'));
  });
}

export const idBaru = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export const simpan = (stor, item) => urus(stor, 'readwrite', (s) => s.put(item));
export const ambil = (stor, id) => urus(stor, 'readonly', (s) => s.get(id));
export const padam = (stor, id) => urus(stor, 'readwrite', (s) => s.delete(id));
export async function semua(stor) {
  const r = await urus(stor, 'readonly', (s) => s.getAll());
  return (r || []).sort((a, b) => b.dibuat - a.dibuat);
}
