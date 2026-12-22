// Skrin Edit cop: semua maklumat cop boleh diubah selepas gambar diambil.

import { $, $$, h, toast, tanya, debounce, TETAPAN_IZIN } from './ui.js';
import { db, bukaGambar, kemasGambar, simpanKeGaleri, kumpulanUntuk, lupakan, tungguTulis } from './simpanan.js';
import { gambarBercop } from './imej.js';
import { keInputMasa, dariInputMasa, tarikhCop } from './format.js';
import { cariAlamat } from './alamat.js';
import {
  gps, togolTray, dalamTray, lokasiTetap, setLokasiTetap, buangLokasiTetap, samaTetap, ikutTetap,
} from './keadaan.js';
import { pergi, balik, daftar } from './nav.js';
import { mintaLokasi, hasilLokasi } from './petapilih.js';
import { potonganUntuk, hasilPotong } from './potong.js';

/** Jarak masa antara gambar bila masa ikut gambar sebelum. */
const JARAK_SAAT = 12;
$('#e-ikut-masa-teks').textContent = `Tambah ${JARAK_SAAT} saat setiap gambar`;

// Saat dipilih dari senarai 00 hingga 59 (di iPhone keluar sebagai roda, tak perlu taip).
$('#e-saat').append(...Array.from({ length: 60 }, (_, i) => h('option', {}, String(i).padStart(2, '0'))));

let item = null;
let sumber = null;
let giliran = [];
let versi = 0;
let berubah = false;
let alamatDisentuh = false; // alamat ditaip/dikosongkan sendiri oleh pengguna
// Salin ke gambar seterusnya dalam set yang sama. null = belum dipilih; hidup sendiri bila masa/potongan diubah.
let ikutMasa = null, ikutPotong = null;
let idIkut = ''; // gambar yang pilihan di atas dibuat untuknya (di luar giliran)
let pengikut = []; // gambar selepas gambar ini dalam set yang sama: [{ id, data }]
// Yang berubah dan belum disalin: { lokasi, masa, potong }.
// 'sambung' = berhenti pada gambar yang dah diubah sendiri; 'semua' = pengguna tekan suis.
let perlu = {};
let bilSalin = 0; // bilangan gambar yang ikut dikemas kini (untuk mesej)
let idSalin = []; // gambar dalam set yang dah ikut lokasi tetap
let kerjaSalin = Promise.resolve();

/** Buka beberapa gambar satu persatu (contohnya selepas import dari galeri). */
export function editGiliran(ids) {
  mulaGiliran(ids);
  pergi(`#edit/${ids[0]}`);
}

function mulaGiliran(ids) {
  giliran = [...ids];
  ikutMasa = null; ikutPotong = null; perlu = {};
}

/** Gambar selepas gambar ini dalam set yang dipilih serentak (masih ada dalam app). */
async function cariPengikut(it) {
  const ids = await kumpulanUntuk(it);
  const semua = await Promise.all(ids.slice(ids.indexOf(it.id) + 1).map((id) => db.ambil('gambar', id)));
  return semua.filter(Boolean).map(({ id, data }) => ({ id, data }));
}

/** Suis hidup kalau dipilih, atau kalau gambar seterusnya memang dah ikut gambar ini. */
const suisMasa = () => ikutMasa ?? !!pengikut[0]?.data.masaSalin;
const suisPotong = () => ikutPotong ?? !!pengikut[0]?.data.potongSalin;

const nombor = (v) => {
  const n = parseFloat(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

function isiBorang() {
  const d = item.data;
  $('#e-cop').checked = d.cop !== false;
  $('#e-medan').hidden = d.cop === false;
  // Tarikh dan masa sampai minit; saat dalam ruang sendiri (pemilih masa iPhone tiada saat).
  $('#e-masa').value = Number.isFinite(d.masa) ? keInputMasa(d.masa).slice(0, 16) : '';
  $('#e-saat').value = Number.isFinite(d.masa) ? String(new Date(d.masa).getSeconds()).padStart(2, '0') : '00';
  $('#e-lat').value = Number.isFinite(d.lat) ? d.lat.toFixed(6) : '';
  $('#e-lon').value = Number.isFinite(d.lon) ? d.lon.toFixed(6) : '';
  const a = d.alamat || [];
  $('#e-a1').value = a[0] || ''; $('#e-a2').value = a[1] || ''; $('#e-a3').value = a[2] || '';
  $('#e-peta').checked = d.peta !== false;
  $$('#e-saiz button').forEach((b) => b.classList.toggle('pilih', +b.dataset.saiz === (d.saiz || 1)));
  $('#e-report').checked = dalamTray(item.id);
  $('#e-potong-teks').textContent = d.potong ? 'Ubah potongan gambar (dah dipotong)' : 'Potong / besarkan gambar';
  $('#e-tetap').checked = samaTetap(d.lat, d.lon);
  kemasNota();

  const pos = giliran.indexOf(item.id);
  const adaGiliran = pos >= 0 && giliran.length > 1;
  $('#e-giliran').textContent = adaGiliran ? `(${pos + 1}/${giliran.length})` : '';
  $('#e-lagi').textContent = adaGiliran && pos < giliran.length - 1 ? 'Seterusnya' : 'Siap';
  $('#e-ikut-masa-baris').hidden = !pengikut.length;
  $('#e-ikut-masa').checked = suisMasa();
  $('#e-ikut-potong-baris').hidden = !pengikut.length || !d.potong;
  $('#e-ikut-potong').checked = suisPotong();
}

function kemasNota() {
  const d = item.data;
  const nota = [];
  const ni = item.notaImport || [];
  const ikut = [d.disalin && 'lokasi', d.masaSalin && `tarikh dan masa (+${JARAK_SAAT} saat)`, d.potongSalin && 'potongan'].filter(Boolean);
  if (ikut.length) nota.push(`Ikut gambar sebelum: ${ikut.join(', ')}.`);
  if (d.disalin || d.ditanda) { /* lokasi dah ditetapkan sendiri */ } else if (ni.includes('lokasi')) nota.push('Gambar ini tiada GPS. Lokasi semasa telefon digunakan, tukar kalau perlu.');
  else if (ni.includes('tiada-lokasi')) nota.push('Gambar ini tiada GPS. Tekan "Pilih atas peta" untuk letak lokasi.');
  if (d.masaSalin) {
    if (!ni.includes('masa') && Number.isFinite(d.masaAsal)) nota.push(`Masa asal gambar: ${tarikhCop(d.masaAsal)}.`);
  } else if (ni.includes('masa') && !d.masaTanda) nota.push('Masa asal tiada dalam gambar. Masa fail digunakan, semak semula.');
  if (!ni.length && item.sumber === 'kamera' && !Number.isFinite(d.lat)) nota.push('GPS belum dapat masa gambar diambil. Tekan "Lokasi semasa" atau "Pilih atas peta".');
  $('#e-nota').textContent = nota.join(' ');
  $('#e-nota').hidden = !nota.length;
  const a = d.lokasiAsal;
  $('#e-asal').hidden = !a || (Math.abs(a.lat - d.lat) < 1.5e-6 && Math.abs(a.lon - d.lon) < 1.5e-6);
}

function bacaBorang() {
  const d = item.data;
  d.cop = $('#e-cop').checked;
  const m = dariInputMasa($('#e-masa').value);
  if (Number.isFinite(m)) {
    d.masa = Math.floor(m / 60000) * 60000 + (+$('#e-saat').value || 0) * 1000;
  }
  // Boleh tampal "1.55770, 110.34590" dalam ruang latitud.
  const latTeks = $('#e-lat').value;
  const pasangan = latTeks.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (pasangan && latTeks.includes(',') && !$('#e-lon').value.trim()) {
    $('#e-lat').value = pasangan[1]; $('#e-lon').value = pasangan[2];
  }
  const lat = nombor($('#e-lat').value), lon = nombor($('#e-lon').value);
  d.lat = lat != null && Math.abs(lat) <= 90 ? lat : null;
  d.lon = lon != null && Math.abs(lon) <= 180 ? lon : null;
  d.alamat = [$('#e-a1').value, $('#e-a2').value, $('#e-a3').value].map((s) => s.trim()).filter(Boolean);
  d.peta = $('#e-peta').checked;
  $('#e-medan').hidden = d.cop === false;
}

async function lukis() {
  if (!item || !sumber) return;
  const v = ++versi;
  const { kanvas } = await gambarBercop(sumber, item.data);
  if (v !== versi || !item) return;
  const c = $('#e-kanvas');
  c.width = kanvas.width; c.height = kanvas.height;
  c.getContext('2d').drawImage(kanvas, 0, 0);
}

const lukisNanti = debounce(lukis, 250);
const simpanNanti = debounce(() => simpanSekarang(), 900);

async function simpanSekarang() {
  if (!item || !berubah) return;
  berubah = false;
  await kemasGambar(item);
}

function ubah() {
  if (!item) return;
  const d = item.data;
  const titik = () => (Number.isFinite(d.lat) && Number.isFinite(d.lon) ? `${d.lat.toFixed(6)},${d.lon.toFixed(6)}` : '');
  const dulu = titik(), saatDulu = Math.floor(d.masa / 1000);
  bacaBorang();
  berubah = true;
  if (Math.floor(d.masa / 1000) !== saatDulu) {
    delete d.masaSalin;
    d.masaTanda = true;
    // Gambar seterusnya terus ikut, kecuali suis dimatikan atau masanya dah diubah sendiri.
    if (pengikut.length && ikutMasa !== false && !pengikut[0].data.masaTanda) {
      ikutMasa = true; perlu.masa ||= 'sambung';
      $('#e-ikut-masa').checked = true;
    }
  }
  if (titik() !== dulu) { delete d.disalin; d.ditanda = true; }
  if ($('#e-tetap').checked && titik()) simpanTetap();
  kemasNota();
  lukisNanti();
  simpanNanti();
}

/** Jadikan lokasi dalam borang lokasi tetap untuk gambar seterusnya. */
function simpanTetap() {
  const d = item.data;
  let alamat = d.alamat;
  // Alamat kosong tapi bukan dikosongkan oleh pengguna: tandakan "belum dapat" supaya dicari kemudian.
  if (!alamat.length && !alamatDisentuh) alamat = samaTetap(d.lat, d.lon) ? lokasiTetap.alamat : null;
  const dulu = JSON.stringify(lokasiTetap);
  setLokasiTetap(d.lat, d.lon, alamat);
  if (JSON.stringify(lokasiTetap) !== dulu) perlu.lokasi ||= 'sambung';
}

const alamatBorang = () => ['#e-a1', '#e-a2', '#e-a3'].map((s) => $(s).value.trim()).filter(Boolean);
function isiAlamat(baris) {
  ['#e-a1', '#e-a2', '#e-a3'].forEach((s, i) => { $(s).value = baris[i] || ''; });
  alamatDisentuh = false;
}

/** Letak lokasi baharu dan cari alamatnya. kekalAlamat: jangan kosongkan alamat sementara mencari. */
async function letakLokasi(lat, lon, alamatAda, { kekalAlamat = false } = {}) {
  const ini = item;
  $('#e-lat').value = lat.toFixed(6);
  $('#e-lon').value = lon.toFixed(6);
  if (alamatAda?.length) isiAlamat(alamatAda);
  else if (!kekalAlamat) isiAlamat([]); // alamat lama bukan untuk lokasi ini
  ubah();
  if (alamatAda?.length) return;
  const baris = await cariAlamat(lat, lon);
  if (!baris) {
    if (item === ini) toast('Alamat tak dapat dicari (tiada line?). Taip sendiri atau cuba lagi nanti.');
    return;
  }
  const sama = (d) => Number.isFinite(d.lat) && Math.abs(d.lat - lat) < 1.5e-6 && Math.abs(d.lon - lon) < 1.5e-6;
  if (samaTetap(lat, lon) && !lokasiTetap.alamat) setLokasiTetap(lat, lon, baris);
  // Pengguna mungkin dah tekan Seterusnya sebelum alamat sampai: isi borang semasa kalau lokasinya sama.
  if (item && sama(item.data) && ((kekalAlamat && item === ini) || (!alamatBorang().length && !alamatDisentuh))) {
    isiAlamat(baris);
    ubah();
  }
  const lain = [...new Set([ini.id, ...idSalin])];
  kerjaSalin = kerjaSalin.then(async () => {
    for (const id of lain) {
      if (id === item?.id) continue;
      await tungguTulis();
      const it = await db.ambil('gambar', id);
      if (it && sama(it.data) && !it.data.alamat?.length) { it.data.alamat = [...baris]; await kemasGambar(it); }
    }
  }).catch(() => {});
}

/** Salin lokasi tetap, masa dan potongan gambar ini ke gambar seterusnya dalam set yang sama. */
function salinKePengikut(ini) {
  const p = perlu;
  perlu = {};
  const ids = ini ? pengikut.map((x) => x.id) : [];
  if (p.lokasi && !lokasiTetap) p.lokasi = false;
  if (!ids.length || !(p.lokasi || p.masa || p.potong)) return kerjaSalin;
  if (p.lokasi) idSalin = ids;
  const { masa, potong } = ini.data;
  const denganMasa = suisMasa() && Number.isFinite(masa), denganPotong = suisPotong();
  kerjaSalin = kerjaSalin.then(async () => {
    await tungguTulis();
    for (const [i, id] of ids.entries()) {
      const it = await db.ambil('gambar', id);
      if (!it) continue;
      // Berhenti pada gambar yang diubah sendiri; gambar selepasnya ikut gambar itu.
      const d = it.data;
      if (d.ditanda && p.lokasi !== 'semua') p.lokasi = false;
      if (d.masaTanda && !(denganMasa && p.masa === 'semua')) p.masa = false;
      if (d.potongTanda && !(denganPotong && p.potong === 'semua')) p.potong = false;
      if (!p.lokasi && !p.masa && !p.potong) break;
      if (p.lokasi) {
        // Lokasi semasa telefon (gambar tanpa GPS) bukan lokasi asal gambar.
        const tanpaGps = it.notaImport?.includes('lokasi');
        ikutTetap(it.data);
        if (tanpaGps) delete it.data.lokasiAsal;
      }
      if (p.masa) salinMasa(it.data, denganMasa ? masa + JARAK_SAAT * 1000 * (i + 1) : null);
      if (p.potong) await salinPotong(it, denganPotong ? potong : null).catch(() => {});
      await kemasGambar(it);
      bilSalin = Math.max(bilSalin, i + 1);
    }
  }).catch(() => {});
  return kerjaSalin;
}

/** masa = null: kembalikan masa asal gambar. */
function salinMasa(d, masa) {
  if (masa != null) {
    if (d.masaAsal === undefined) d.masaAsal = d.masa;
    d.masa = masa;
    d.masaSalin = true;
    delete d.masaTanda;
  } else if (d.masaSalin) {
    d.masa = d.masaAsal;
    delete d.masaSalin;
    delete d.masaAsal;
  }
}

/** potong = null: buang potongan yang disalin sebelum ini. */
async function salinPotong(it, potong) {
  if (potong) {
    const g = await bukaGambar(it, 640, false);
    it.data.potong = potonganUntuk(potong, g.width, g.height);
    it.data.potongSalin = true;
    delete it.data.potongTanda;
  } else if (it.data.potongSalin) {
    it.data.potong = null;
    delete it.data.potongSalin;
  }
}

/** Ambil tarikh/masa terakhir dari borang (pemilih iPhone kadang-kadang lambat beri isyarat). */
function kutipMasa() {
  if (!item) return;
  const m = dariInputMasa($('#e-masa').value);
  if (!Number.isFinite(m)) return;
  const saat = Math.floor(m / 60000) * 60 + (+$('#e-saat').value || 0);
  if (saat !== Math.floor(item.data.masa / 1000)) ubah();
}

async function seterusnya() {
  kutipMasa();
  await simpanSekarang();
  await salinKePengikut(item);
  const pos = giliran.indexOf(item?.id);
  if (pos >= 0 && pos < giliran.length - 1) {
    bilSalin = 0;
    pergi(`#edit/${giliran[pos + 1]}`, { ganti: true });
  } else {
    giliran = [];
    balik();
  }
}

daftar('edit', {
  async buka([id]) {
    item = null; sumber = null; berubah = false; alamatDisentuh = false; pengikut = [];
    await kerjaSalin;
    await tungguTulis();
    const it = id && await db.ambil('gambar', id);
    if (!it) { toast('Gambar tidak dijumpai.'); balik(); return; }
    const ikut = await cariPengikut(it);
    item = it;
    pengikut = ikut;
    if (!giliran.includes(id)) {
      giliran = [];
      if (id !== idIkut) mulaGiliran([]);
    }
    idIkut = id;
    if (hasilPotong() === id && pengikut.length && ikutPotong !== false && !pengikut[0].data.potongTanda
      && (item.data.potong || suisPotong())) {
      ikutPotong = true; perlu.potong ||= 'sambung';
    }
    isiBorang();
    const h = hasilLokasi();
    $('#e-memuat').textContent = 'Memuat…';
    $('#e-memuat').hidden = false;
    try {
      sumber = await bukaGambar(item, 1280);
    } catch (e) {
      $('#e-memuat').textContent = `Gambar tidak dapat dibuka (${e.message || e.name}). Padam gambar ini dan ambil atau import semula.`;
      return;
    }
    $('#e-memuat').hidden = true;
    await lukis();
    if (h) {
      // Tanda atas peta sekali: gambar seterusnya terus ikut lokasi ini.
      $('#e-tetap').checked = true;
      letakLokasi(h.lat, h.lon);
      toast('Gambar seterusnya ikut lokasi ini.');
    }
  },
  async tutup() {
    kutipMasa();
    await simpanSekarang();
    await salinKePengikut(item);
    item = null; sumber = null;
    if (/^#(peta|potong)/.test(location.hash)) return; // akan balik semula ke sini
    if (bilSalin && !giliran.length) toast(`${bilSalin} gambar lain dalam set ini ikut dikemas kini.`);
    bilSalin = 0;
  },
});

// ---------- acara borang ----------
['#e-a1', '#e-a2', '#e-a3'].forEach((s) => $(s).addEventListener('input', () => { alamatDisentuh = true; }));
['#e-masa', '#e-saat', '#e-lat', '#e-lon', '#e-a1', '#e-a2', '#e-a3'].forEach((s) => $(s).addEventListener('input', ubah));
$('#e-masa').addEventListener('change', kutipMasa);
['#e-cop', '#e-peta'].forEach((s) => $(s).addEventListener('change', ubah));
$$('#e-saiz button').forEach((b) => b.addEventListener('click', () => {
  item.data.saiz = +b.dataset.saiz;
  $$('#e-saiz button').forEach((x) => x.classList.toggle('pilih', x === b));
  ubah();
}));

$('#e-report').addEventListener('change', (e) => {
  if (!togolTray(item.id, e.target.checked)) {
    e.target.checked = false;
    toast('Report boleh ada 6 gambar saja. Buang satu dulu dalam skrin Report.');
  }
});

$('#e-gps').addEventListener('click', () => {
  if (gps.status !== 'ada') {
    toast(gps.status === 'tolak' ? `Lokasi ditolak. Benarkan lokasi dalam ${TETAPAN_IZIN}.` : 'GPS belum dapat. Tunggu sekejap di kawasan terbuka.');
    return;
  }
  $('#e-tetap').checked = false;
  if (lokasiTetap) { buangLokasiTetap(); toast('Gambar baru guna GPS semula.'); }
  letakLokasi(gps.lat, gps.lon, gps.alamat);
});

$('#e-tetap').addEventListener('change', (e) => {
  if (!item) return;
  if (!e.target.checked) {
    buangLokasiTetap();
    perlu.lokasi = false;
    toast('Gambar baru guna GPS semula.');
    return;
  }
  bacaBorang();
  if (!Number.isFinite(item.data.lat) || !Number.isFinite(item.data.lon)) {
    e.target.checked = false;
    toast('Letak lokasi dulu. Tekan "Pilih atas peta".');
    return;
  }
  simpanTetap();
  perlu.lokasi = 'semua';
  toast('Gambar seterusnya ikut lokasi ini.');
});

$('#e-ikut-masa').addEventListener('change', (e) => { ikutMasa = e.target.checked; perlu.masa = 'semua'; });
$('#e-ikut-potong').addEventListener('change', (e) => { ikutPotong = e.target.checked; perlu.potong = 'semua'; });

$('#e-asal').addEventListener('click', () => {
  const a = item?.data.lokasiAsal;
  if (!a) return;
  $('#e-tetap').checked = false; // gambar ini sahaja; lokasi tetap kekal untuk gambar lain
  letakLokasi(a.lat, a.lon, a.alamat);
});

$('#e-pilih-peta').addEventListener('click', async () => {
  await simpanSekarang();
  const lat = nombor($('#e-lat').value), lon = nombor($('#e-lon').value);
  mintaLokasi(lat ?? gps.lat, lon ?? gps.lon);
});

$('#e-cari-alamat').addEventListener('click', async () => {
  const lat = nombor($('#e-lat').value), lon = nombor($('#e-lon').value);
  if (lat == null || lon == null) { toast('Isi latitud dan longitud dulu.'); return; }
  const b = $('#e-cari-alamat');
  b.disabled = true; b.textContent = 'Mencari…';
  await letakLokasi(lat, lon, null, { kekalAlamat: true });
  b.disabled = false; b.textContent = 'Cari alamat dari koordinat';
});

$('#e-padam').addEventListener('click', async () => {
  if (!item) return;
  if (!await tanya('Padam gambar ini dari app?\nSalinan yang dah disimpan dalam galeri tidak terjejas.', { ya: 'Padam', bahaya: true })) return;
  const id = item.id;
  togolTray(id, false);
  lupakan(id);
  await db.padam('gambar', id);
  berubah = false;
  giliran = giliran.filter((x) => x !== id);
  toast('Gambar dipadam.');
  balik();
});

$('#e-lagi').addEventListener('click', seterusnya);

$('#e-potong').addEventListener('click', async () => {
  if (!item) return;
  kutipMasa();
  bacaBorang();
  await simpanSekarang();
  pergi(`#potong/${item.id}`);
});

$('#e-simpan').addEventListener('click', async () => {
  if (!item) return;
  const b = $('#e-simpan');
  b.disabled = true; b.textContent = 'Menyimpan…';
  try {
    kutipMasa();
    bacaBorang();
    berubah = true;
    await simpanSekarang();
    const { adaPeta, hasil } = await simpanKeGaleri(item);
    if (hasil !== 'disimpan') { toast('Belum disimpan ke galeri.'); return; }
    toast(adaPeta ? 'Disimpan ke galeri.' : 'Disimpan tanpa peta kecil (tiada line). Simpan semula bila ada line.');
    await seterusnya();
  } catch (e) {
    toast(`Gagal simpan: ${e.message}`);
  } finally {
    b.disabled = false; b.textContent = 'Simpan ke galeri';
  }
});
