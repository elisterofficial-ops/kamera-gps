// Skrin Report: gambar bertindan di kiri, teks yang ditaip sendiri di kanan.
// App tidak menulis teks report: pengguna taip ikut format yang ditetapkan.

import { $, h, toast, tanya, pilih, debounce, kongsi, pilihFail, keGaleri, iOS } from './ui.js';
import { db, bukaGambar, importFail, kumpulanBaru, tungguTulis } from './simpanan.js';
import { lukisReport, gambarKecil, keBlob } from './imej.js';
import { tarikhCop, namaFail } from './format.js';
import { tray, setTray, teksDraf, gps, gpsSegar, tetapan } from './keadaan.js';
import { pergi, daftar, skrinSemasa } from './nav.js';

let item = [];
let versi = 0;
let sedia = { versi: -1, blob: null, kanvas: null };
const urlKecil = new Map();

const idReport = {
  get: () => localStorage.getItem('kgps-report-id') || '',
  set: (v) => (v ? localStorage.setItem('kgps-report-id', v) : localStorage.removeItem('kgps-report-id')),
};

function url(it) {
  if (!it.kecil) return '';
  const k = `${it.id}:${it.kecil.size}`;
  if (!urlKecil.has(k)) urlKecil.set(k, URL.createObjectURL(it.kecil));
  return urlKecil.get(k);
}

async function muatItem() {
  const semua = await Promise.all(tray.map((id) => db.ambil('gambar', id)));
  item = semua.filter(Boolean);
  if (item.length !== tray.length) setTray(item.map((x) => x.id));
}

function senarai() {
  const kotak = $('#r-senarai');
  $('#r-bil').textContent = `(${item.length}/6)`;
  kotak.replaceChildren(...item.map((it, i) => h('div', { class: 'r-item' },
    h('span', { class: 'no' }, String(i + 1)),
    h('img', { src: url(it), alt: '', onclick: () => pergi(`#edit/${it.id}`) }),
    h('span', { class: 'isi', onclick: () => pergi(`#edit/${it.id}`) },
      Number.isFinite(it.data.masa) ? tarikhCop(it.data.masa) : '', h('br'), (it.data.alamat || [])[0] || ''),
    h('button', { class: 'ikon', 'aria-label': 'Naik', disabled: i === 0, onclick: () => alih(i, -1) }, '↑'),
    h('button', { class: 'ikon', 'aria-label': 'Turun', disabled: i === item.length - 1, onclick: () => alih(i, 1) }, '↓'),
    h('button', { class: 'ikon', 'aria-label': 'Buang dari report', onclick: () => buang(i) }, '✕'),
  )));
  $('#r-dari-app').disabled = $('#r-dari-galeri').disabled = item.length >= 6;
}

function alih(i, arah) {
  const j = i + arah;
  [item[i], item[j]] = [item[j], item[i]];
  setTray(item.map((x) => x.id));
  senarai();
  susun();
}

function buang(i) {
  item.splice(i, 1);
  setTray(item.map((x) => x.id));
  senarai();
  susun();
}

async function susun() {
  const v = ++versi;
  sedia = { versi: -1, blob: null, kanvas: null };
  $('#r-memuat').hidden = false;
  try {
    const sumber = await Promise.all(item.map((it) => bukaGambar(it, 1600)));
    if (v !== versi) return;
    const { kanvas, terpotong } = await lukisReport(
      sumber.map((s, i) => ({ sumber: s, data: item[i].data })), $('#r-teks').value, 2048);
    if (v !== versi) return;
    const c = $('#r-kanvas');
    c.width = 1024; c.height = 1024;
    c.getContext('2d').drawImage(kanvas, 0, 0, 1024, 1024);
    const nota = [];
    if (!item.length) nota.push('Belum ada gambar. Ambil gambar dengan kamera, atau tekan "+ Gambar dalam app".');
    if (terpotong) nota.push('Teks terlalu panjang, bahagian bawah tidak muat. Pendekkan teks atau kurangkan baris kosong.');
    $('#r-nota').textContent = nota.join(' ');
    $('#r-nota').hidden = !nota.length;
    const blob = await keBlob(kanvas, 0.9);
    if (v !== versi) return;
    sedia = { versi: v, blob, kanvas };
  } catch (e) {
    toast(`Report gagal disusun: ${e.message}`);
  } finally {
    if (v === versi) $('#r-memuat').hidden = true;
  }
}

const susunNanti = debounce(susun, 450);

async function pastiSedia() {
  if (sedia.versi === versi && sedia.blob) return sedia;
  await susun();
  return sedia;
}

async function simpanRekod(s) {
  const id = idReport.get() || db.idBaru();
  const lama = await db.ambil('report', id);
  await db.simpan('report', {
    id,
    dibuat: lama?.dibuat || Date.now(),
    dikemas: Date.now(),
    teks: $('#r-teks').value,
    gambar: item.map((x) => x.id),
    kecil: await gambarKecil(s.kanvas, 400),
  });
  idReport.set(id);
}

async function kosongkan() {
  const jawab = await pilih('Mula report baharu?', [
    { label: 'Buang gambar, simpan teks', nilai: 'gambar', kelas: 'utama' },
    { label: 'Kosongkan gambar dan teks', nilai: 'semua', kelas: 'sekunder' },
    { label: 'Batal', nilai: null, kelas: 'sekunder' },
  ]);
  if (!jawab) return;
  setTray([]);
  idReport.set('');
  if (jawab === 'semua') { $('#r-teks').value = ''; teksDraf.set(''); }
  item = [];
  senarai();
  susun();
  toast('Report baharu. Gambar lama masih ada dalam "Semua gambar".');
}

daftar('report', {
  async buka() {
    $('#r-teks').value = teksDraf.get();
    await tungguTulis();
    await muatItem();
    senarai();
    await susun();
  },
  tutup() { teksDraf.set($('#r-teks').value); },
});

$('#r-teks').addEventListener('input', () => {
  teksDraf.set($('#r-teks').value);
  sedia = { versi: -1, blob: null, kanvas: null };
  susunNanti();
});

$('#r-dari-app').addEventListener('click', () => pergi('#gambar?pilih=1'));

$('#r-dari-galeri').addEventListener('click', async () => {
  const fail = await pilihFail({ banyak: true });
  if (!fail.length) return;
  const ruang = 6 - item.length;
  if (fail.length > ruang) toast(`Report boleh ada 6 gambar. ${ruang} gambar pertama saja dimasukkan.`);
  $('#r-memuat').hidden = false;
  const lalai = { peta: tetapan.peta, saiz: tetapan.saiz, cop: true };
  const ganti = gpsSegar() ? { lat: gps.lat, lon: gps.lon, alamat: gps.alamat } : null;
  let tiadaGps = 0;
  const kump = kumpulanBaru(fail.length);
  for (const [i, f] of fail.slice(0, ruang).entries()) {
    try {
      const it = await importFail(f, lalai, ganti, kump[i]);
      if (it.notaImport?.some((n) => n !== 'masa')) tiadaGps++;
      item.push(it);
    } catch (e) {
      toast(`"${f.name}" gagal dimasukkan: ${e.message || e.name}.`, { lama: 8000 });
    }
  }
  setTray(item.map((x) => x.id));
  senarai();
  await susun();
  if (tiadaGps) toast(`${tiadaGps} gambar tiada GPS. Tekan gambar itu untuk semak lokasi cop.`);
});

$('#r-baharu').addEventListener('click', kosongkan);
$('#r-lama').addEventListener('click', () => pergi('#lama'));

$('#r-simpan').addEventListener('click', async () => {
  const s = await pastiSedia();
  if (!s.blob) return;
  const hasil = await keGaleri([{ blob: s.blob, nama: namaFail('Report', Date.now()) }]);
  if (hasil !== 'disimpan') return;
  await simpanRekod(s);
  toast('Report disimpan ke galeri.');
});

$('#r-hantar').addEventListener('click', async () => {
  const s = await pastiSedia();
  if (!s.blob) return;
  if (!item.length && !(await tanya('Report belum ada gambar. Hantar juga?', { ya: 'Hantar' }))) return;
  const nama = namaFail('Report', Date.now());
  let hasil;
  try { hasil = await kongsi(s.blob, nama); } catch (e) { toast(`Gagal kongsi: ${e.message}`); return; }
  if (hasil === 'batal') return;
  if (hasil === 'tekan-lagi') { toast('Report dah siap. Tekan Hantar WhatsApp sekali lagi.'); return; }
  if (hasil === 'tiada') {
    await keGaleri([{ blob: s.blob, nama }]);
    await simpanRekod(s);
    toast('Perkongsian tidak disokong di sini. Report disimpan ke galeri; hantar dari galeri.');
    return;
  }
  // Android: salinan juga masuk galeri. iPhone: tak boleh tanpa tekan lagi; salinan ada dalam Report lama.
  if (!iOS) await keGaleri([{ blob: s.blob, nama }]);
  await simpanRekod(s);
  toast(iOS ? 'Report dihantar. Salinan ada dalam Report lama.' : 'Report dihantar dan disimpan dalam galeri.',
    { butang: 'Report baharu', tindakan: kosongkan });
});

// ---------- Report lama ----------
daftar('lama', {
  async buka() {
    const senaraiR = await db.semua('report');
    $('#l-kosong').hidden = senaraiR.length > 0;
    $('#l-senarai').replaceChildren(...senaraiR.map((r) => {
      const src = r.kecil ? URL.createObjectURL(r.kecil) : '';
      const baris1 = (r.teks || '').split('\n').find((x) => x.trim()) || '(tiada teks)';
      return h('div', { class: 'l-item' },
        h('img', { src, alt: '', onclick: () => bukaLama(r) }),
        h('div', { onclick: () => bukaLama(r) },
          tarikhCop(r.dikemas || r.dibuat).slice(0, -3), h('small', {}, baris1), h('small', {}, `${r.gambar.length} gambar`)),
        h('button', { class: 'teks-btn', onclick: () => padamLama(r) }, 'Padam'));
    }));
  },
});

async function bukaLama(r) {
  if (!await tanya('Buka report ini untuk diedit?\nGambar dan teks dalam skrin Report sekarang akan diganti.', { ya: 'Buka' })) return;
  const ada = (await Promise.all(r.gambar.map((id) => db.ambil('gambar', id)))).filter(Boolean);
  setTray(ada.map((x) => x.id));
  teksDraf.set(r.teks || '');
  idReport.set(r.id);
  if (ada.length < r.gambar.length) toast(`${r.gambar.length - ada.length} gambar report ini dah dipadam dari app.`);
  pergi('#report', { ganti: true });
}

async function padamLama(r) {
  if (!await tanya('Padam report ini dari app?\nSalinan dalam galeri tidak terjejas.', { ya: 'Padam', bahaya: true })) return;
  await db.padam('report', r.id);
  if (idReport.get() === r.id) idReport.set('');
  if (skrinSemasa() === 'lama') daftarSemula();
}

function daftarSemula() {
  // Lukis semula senarai Report lama.
  pergi('#lama', { ganti: true });
}
