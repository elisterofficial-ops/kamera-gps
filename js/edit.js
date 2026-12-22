// Skrin Edit cop: semua maklumat cop boleh diubah selepas gambar diambil.

import { $, $$, toast, tanya, debounce, TETAPAN_IZIN } from './ui.js';
import { db, bukaGambar, kemasGambar, simpanKeGaleri, lupakan, tungguTulis } from './simpanan.js';
import { gambarBercop } from './imej.js';
import { keInputMasa, dariInputMasa } from './format.js';
import { cariAlamat } from './alamat.js';
import { gps, togolTray, dalamTray } from './keadaan.js';
import { pergi, balik, daftar } from './nav.js';
import { mintaLokasi, hasilLokasi } from './petapilih.js';

let item = null;
let sumber = null;
let giliran = [];
let versi = 0;
let berubah = false;

/** Buka beberapa gambar satu persatu (contohnya selepas import dari galeri). */
export function editGiliran(ids) {
  giliran = [...ids];
  pergi(`#edit/${ids[0]}`);
}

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
  $('#e-saat').value = Number.isFinite(d.masa) ? String(new Date(d.masa).getSeconds()).padStart(2, '0') : '';
  $('#e-lat').value = Number.isFinite(d.lat) ? d.lat.toFixed(6) : '';
  $('#e-lon').value = Number.isFinite(d.lon) ? d.lon.toFixed(6) : '';
  const a = d.alamat || [];
  $('#e-a1').value = a[0] || ''; $('#e-a2').value = a[1] || ''; $('#e-a3').value = a[2] || '';
  $('#e-peta').checked = d.peta !== false;
  $$('#e-saiz button').forEach((b) => b.classList.toggle('pilih', +b.dataset.saiz === (d.saiz || 1)));
  $('#e-report').checked = dalamTray(item.id);
  $('#e-potong-teks').textContent = d.potong ? 'Ubah potongan gambar (dah dipotong)' : 'Potong / besarkan gambar';

  const nota = [];
  const ni = item.notaImport || [];
  if (ni.includes('lokasi')) nota.push('Gambar ini tiada GPS. Lokasi semasa telefon digunakan, tukar kalau perlu.');
  if (ni.includes('tiada-lokasi')) nota.push('Gambar ini tiada GPS. Tekan "Pilih atas peta" untuk letak lokasi.');
  if (ni.includes('masa')) nota.push('Masa asal tiada dalam gambar. Masa fail digunakan, semak semula.');
  if (!ni.length && item.sumber === 'kamera' && !Number.isFinite(d.lat)) nota.push('GPS belum dapat masa gambar diambil. Tekan "Lokasi semasa" atau "Pilih atas peta".');
  $('#e-nota').textContent = nota.join(' ');
  $('#e-nota').hidden = !nota.length;

  const pos = giliran.indexOf(item.id);
  const adaGiliran = pos >= 0 && giliran.length > 1;
  $('#e-giliran').textContent = adaGiliran ? `(${pos + 1}/${giliran.length})` : '';
  $('#e-lagi').textContent = adaGiliran && pos < giliran.length - 1 ? 'Seterusnya' : 'Siap';
}

function bacaBorang() {
  const d = item.data;
  d.cop = $('#e-cop').checked;
  const m = dariInputMasa($('#e-masa').value);
  if (Number.isFinite(m)) {
    const saat = Math.min(59, Math.max(0, parseInt($('#e-saat').value, 10) || 0));
    d.masa = Math.floor(m / 60000) * 60000 + saat * 1000;
  }
  // Boleh tampal "1.53877, 110.78119" dalam ruang latitud.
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
  bacaBorang();
  berubah = true;
  lukisNanti();
  simpanNanti();
}

async function letakLokasi(lat, lon, alamatAda) {
  $('#e-lat').value = lat.toFixed(6);
  $('#e-lon').value = lon.toFixed(6);
  ubah();
  const baris = alamatAda?.length ? alamatAda : await cariAlamat(lat, lon);
  if (!item) return;
  if (baris) {
    $('#e-a1').value = baris[0] || ''; $('#e-a2').value = baris[1] || ''; $('#e-a3').value = baris[2] || '';
    ubah();
  } else {
    toast('Alamat tak dapat dicari (tiada line?). Taip sendiri atau cuba lagi nanti.');
  }
}

async function seterusnya() {
  await simpanSekarang();
  const pos = giliran.indexOf(item?.id);
  if (pos >= 0 && pos < giliran.length - 1) {
    pergi(`#edit/${giliran[pos + 1]}`, { ganti: true });
  } else {
    giliran = [];
    balik();
  }
}

daftar('edit', {
  async buka([id]) {
    item = null; sumber = null; berubah = false;
    await tungguTulis();
    const it = id && await db.ambil('gambar', id);
    if (!it) { toast('Gambar tidak dijumpai.'); balik(); return; }
    item = it;
    if (!giliran.includes(id)) giliran = [];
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
    if (h) letakLokasi(h.lat, h.lon);
  },
  async tutup() {
    await simpanSekarang();
    item = null; sumber = null;
  },
});

// ---------- acara borang ----------
['#e-masa', '#e-saat', '#e-lat', '#e-lon', '#e-a1', '#e-a2', '#e-a3'].forEach((s) => $(s).addEventListener('input', ubah));
// Kemaskan paparan saat (contoh 7 jadi 07, 75 jadi 59) bila keluar dari ruang.
$('#e-saat').addEventListener('change', () => {
  const v = $('#e-saat').value.trim();
  if (v === '') return;
  $('#e-saat').value = String(Math.min(59, Math.max(0, parseInt(v, 10) || 0))).padStart(2, '0');
});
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
  letakLokasi(gps.lat, gps.lon, gps.alamat);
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
  await letakLokasi(lat, lon);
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
  bacaBorang();
  await simpanSekarang();
  pergi(`#potong/${item.id}`);
});

$('#e-simpan').addEventListener('click', async () => {
  if (!item) return;
  const b = $('#e-simpan');
  b.disabled = true; b.textContent = 'Menyimpan…';
  try {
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
