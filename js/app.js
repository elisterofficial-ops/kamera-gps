// Kamera GPS: sambung semua skrin.

import { $, $$, toast, pilih, pilihFail, MB, iOS, keGaleri, TETAPAN_IZIN } from './ui.js';
import { daftar, pergi, render, skrinSemasa } from './nav.js';
import {
  VERSI, tetapan, simpanTetapan, gps, mulaGps, bilaGpsBerubah, gpsSegar,
  tray, togolTray, bilaTrayBerubah, alamatUntuk,
  lokasiTetap, setLokasiTetap, buangLokasiTetap, samaTetap, bilaTetapBerubah,
} from './keadaan.js';
import {
  mulaKamera, hentiKamera, tukarKamera, togolLampu, tangkap, dataSemasa, lukisLapisan, kameraHidup, mintaIzinGerak,
} from './kamera.js';
import { db, gambarBaru, simpanKeGaleri, janaPenuh, tandaDisimpan, importFail, kumpulanBaru } from './simpanan.js';
import { editGiliran } from './edit.js';
import { koordinatCop } from './format.js';
import './gambar.js';
import './report.js';
import { mintaLokasi, hasilLokasi } from './petapilih.js';
import { cariAlamat } from './alamat.js';
import './potong.js';

// ---------- Skrin kamera ----------
daftar('kamera', {
  async buka() {
    const h = hasilLokasi();
    if (h) tandaTetap(h.lat, h.lon);
    await mulaKamera();
    lukisLapisan();
  },
  tutup() { hentiKamera(); },
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) ingatTetap();
  if (document.hidden) hentiKamera();
  else if (skrinSemasa() === 'kamera' && !kameraHidup()) mulaKamera();
});

function kemasGps() {
  const b = $('#b-gps'), t = $('#gps-teks');
  b.className = 'cip';
  if (lokasiTetap) {
    t.textContent = 'Lokasi tetap'; b.classList.add('tetap');
  } else if (gps.status === 'ada') {
    const k = Math.round(gps.ketepatan || 0);
    t.textContent = `GPS ±${k} m`;
    b.classList.add(k <= 15 ? 'ok' : k <= 50 ? 'sederhana' : 'lemah');
  } else if (gps.status === 'tolak') {
    t.textContent = 'GPS ditolak'; b.classList.add('tolak');
  } else if (gps.status === 'tiada') {
    t.textContent = 'Tiada GPS'; b.classList.add('tolak');
  } else {
    t.textContent = 'Mencari GPS…';
  }
}
const segarLokasi = () => { kemasGps(); if (skrinSemasa() === 'kamera') lukisLapisan(); };
bilaGpsBerubah(segarLokasi);
bilaTetapBerubah(segarLokasi);

/** Tanda lokasi atas peta sekali; semua gambar seterusnya ikut lokasi ini. */
async function tandaTetap(lat, lon) {
  setLokasiTetap(lat, lon);
  toast('Gambar seterusnya ikut lokasi ini.');
  const baris = await cariAlamat(lat, lon);
  if (baris && samaTetap(lat, lon) && !lokasiTetap.alamat) setLokasiTetap(lat, lon, baris);
}

const TIADA_ALAMAT = 'Alamat belum dapat (perlu line internet)';

$('#b-gps').addEventListener('click', async () => {
  const t = lokasiTetap;
  let mesej, pilihan;
  if (t) {
    mesej = `Semua gambar baru ikut lokasi ini:\n${koordinatCop(t.lat, t.lon)}\n${t.alamat?.length ? t.alamat.join(', ') : TIADA_ALAMAT}`;
    pilihan = [
      { label: 'Guna GPS semula', nilai: 'gps', kelas: 'utama' },
      { label: 'Tukar lokasi atas peta', nilai: 'peta' },
    ];
  } else {
    if (gps.status === 'ada') {
      mesej = `GPS ±${Math.round(gps.ketepatan)} m\n${koordinatCop(gps.lat, gps.lon)}\n${gps.alamat.length ? gps.alamat.join(', ') : TIADA_ALAMAT}`;
    } else if (gps.status === 'tolak') {
      mesej = `Lokasi ditolak. Benarkan lokasi dalam ${TETAPAN_IZIN}, kemudian buka semula app.`;
    } else {
      mesej = 'Sedang mencari GPS. Pastikan Lokasi telefon dihidupkan dan cuba di kawasan terbuka.';
    }
    pilihan = [{ label: 'Tanda lokasi atas peta', nilai: 'peta', kelas: 'utama' }];
  }
  const j = await pilih(mesej, [...pilihan, { label: 'Tutup', nilai: null }]);
  if (j === 'gps') { buangLokasiTetap(); toast('Gambar baru guna GPS semula.'); }
  if (j === 'peta') mintaLokasi(t ? t.lat : gps.lat, t ? t.lon : gps.lon);
});

/** Hari baharu: ingatkan sekali kalau lokasi tetap semalam masih dipakai. */
function ingatTetap() {
  if (!lokasiTetap || lokasiTetap.hari === new Date().toDateString()) return;
  setLokasiTetap(lokasiTetap.lat, lokasiTetap.lon, lokasiTetap.alamat); // kemas kini tarikh
  const nama = lokasiTetap.alamat?.length ? lokasiTetap.alamat.join(', ') : koordinatCop(lokasiTetap.lat, lokasiTetap.lon);
  toast(`Lokasi tetap dari sebelum ini masih dipakai: ${nama}.`, {
    butang: 'Guna GPS', tindakan: () => { buangLokasiTetap(); toast('Gambar baru guna GPS semula.'); }, lama: 15000,
  });
}

async function kemasReportBtn() {
  $('#report-bil').textContent = String(tray.length);
  const img = $('#report-thumb');
  const akhir = tray[tray.length - 1];
  const it = akhir && await db.ambil('gambar', akhir);
  if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
  if (it?.kecil) {
    img.dataset.url = URL.createObjectURL(it.kecil);
    img.src = img.dataset.url;
  } else {
    img.removeAttribute('src');
    delete img.dataset.url;
  }
}
bilaTrayBerubah(kemasReportBtn);

let sibuk = false;
let giliranProses = Promise.resolve();

/** Selepas dapat gambar asal (dari kamera dalam app atau kamera telefon). */
async function prosesGambar(blob, data) {
  data.alamat = await alamatUntuk(data, 2500);
  const semak = tetapan.selepas === 'semak';
  const item = await gambarBaru(blob, data, 'kamera', {}, semak);
  const masuk = togolTray(item.id, true);
  if (semak) {
    pergi(`#edit/${item.id}`);
    return;
  }
  let tambahan = data.disalin ? ' Ikut lokasi tetap.' : '';
  if (!Number.isFinite(data.lat)) tambahan = ' Tiada lokasi (GPS belum dapat).';
  if (!masuk) tambahan += ' Report dah penuh (6 gambar), gambar ini tak dimasukkan.';

  if (iOS) {
    // iPhone tak benarkan simpan ke Photos tanpa tekan butang: sediakan dulu, simpan bila ditekan.
    const j = await janaPenuh(item);
    kemasReportBtn();
    const peta = j.adaPeta ? '' : ' Tanpa peta kecil (tiada line).';
    toast(`Gambar sedia dalam app.${peta}${tambahan}`, {
      butang: 'Simpan ke Photos',
      tindakan: async () => { if (await keGaleri([j]) === 'disimpan') await tandaDisimpan(item); },
    });
    return;
  }

  const { adaPeta } = await simpanKeGaleri(item);
  kemasReportBtn();
  const mesej = (adaPeta ? 'Disimpan ke galeri.' : 'Disimpan tanpa peta kecil (tiada line).') + tambahan;
  toast(mesej, { butang: 'Edit', tindakan: () => pergi(`#edit/${item.id}`) });
}

$('#b-tangkap').addEventListener('click', async () => {
  mintaIzinGerak(); // iPhone: izin sensor gerakan (untuk gambar melintang bila putaran skrin dikunci)
  if (sibuk || !kameraHidup()) return;
  sibuk = true;
  const b = $('#b-tangkap');
  b.classList.add('sibuk');
  const kilat = $('#kilat');
  kilat.classList.add('on');
  setTimeout(() => kilat.classList.remove('on'), 60);
  const data = dataSemasa();
  let blob;
  try {
    blob = await tangkap();
  } catch (e) {
    toast(`Gagal ambil gambar: ${e.message}`);
    return;
  } finally {
    sibuk = false;
    b.classList.remove('sibuk');
  }
  if (tetapan.selepas === 'semak') {
    try { await prosesGambar(blob, data); } catch (e) { toast(`Gagal simpan gambar: ${e.message}`); }
    return;
  }
  // Simpan di belakang supaya boleh terus ambil gambar seterusnya.
  giliranProses = giliranProses
    .then(() => prosesGambar(blob, data))
    .catch((e) => toast(`Gagal simpan gambar: ${e.message}`));
});

$('#b-tukar').addEventListener('click', tukarKamera);
$('#b-lampu').addEventListener('click', togolLampu);
$('#b-cuba-kamera').addEventListener('click', () => mulaKamera());

$('#b-kamera-telefon').addEventListener('click', async () => {
  const [fail] = await pilihFail({ kamera: true });
  if (!fail) return;
  const data = dataSemasa();
  try { await prosesGambar(fail, data); } catch (e) { toast(`Gagal: ${e.message}`); }
});

$('#b-galeri').addEventListener('click', async () => {
  const fail = await pilihFail({ banyak: true });
  if (!fail.length) return;
  toast(`Memproses ${fail.length} gambar…`);
  const lalai = { peta: tetapan.peta, saiz: tetapan.saiz, cop: true };
  const ganti = gpsSegar() ? { lat: gps.lat, lon: gps.lon, alamat: gps.alamat } : null;
  const ids = [];
  const kump = kumpulanBaru(fail.length);
  for (const [i, f] of fail.entries()) {
    try {
      const it = await importFail(f, lalai, ganti, kump[i]);
      ids.push(it.id);
      togolTray(it.id, true);
    } catch (e) {
      toast(`"${f.name}" gagal dimasukkan: ${e.message || e.name}.`, { lama: 8000 });
    }
  }
  if (ids.length) editGiliran(ids);
});

$('#b-report').addEventListener('click', () => pergi('#report'));

// ---------- Menu dan tetapan ----------
const menu = $('#menu');

function isiTetapan() {
  $$('#t-selepas button').forEach((b) => b.classList.toggle('pilih', b.dataset.nilai === tetapan.selepas));
  $$('#t-saiz button').forEach((b) => b.classList.toggle('pilih', +b.dataset.nilai === tetapan.saiz));
  $('#t-peta').checked = tetapan.peta;
  $('#t-versi').textContent = VERSI;
  navigator.storage?.estimate?.().then((e) => {
    $('#t-simpanan').textContent = `Simpanan app: ${MB(e.usage || 0)} digunakan.`;
  });
}

$('#b-menu').addEventListener('click', () => { isiTetapan(); menu.showModal(); });
$('#t-tutup').addEventListener('click', () => menu.close());
menu.addEventListener('click', (e) => { if (e.target === menu) menu.close(); });
$$('[data-pergi]').forEach((b) => b.addEventListener('click', () => { menu.close(); pergi(b.dataset.pergi); }));
$$('#t-selepas button').forEach((b) => b.addEventListener('click', () => {
  tetapan.selepas = b.dataset.nilai; simpanTetapan(); isiTetapan();
}));
$$('#t-saiz button').forEach((b) => b.addEventListener('click', () => {
  tetapan.saiz = +b.dataset.nilai; simpanTetapan(); isiTetapan(); lukisLapisan();
}));
$('#t-peta').addEventListener('change', (e) => { tetapan.peta = e.target.checked; simpanTetapan(); lukisLapisan(); });

// ---------- Mula ----------
kemasGps();
kemasReportBtn();
mulaGps();
navigator.storage?.persist?.();
render();
ingatTetap();

const ujianLokal = ['localhost', '127.0.0.1'].includes(location.hostname) && !location.search.includes('sw');
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !ujianLokal) {
  pantauVersi().catch(() => {});
}

/**
 * Versi baharu dimuat turun di belakang. Kalau app baru dibuka dan belum disentuh, terus tukar;
 * kalau sedang digunakan, tanya dulu supaya kerja tak terganggu.
 */
async function pantauVersi() {
  const sw = navigator.serviceWorker;
  let disentuh = false;
  document.addEventListener('pointerdown', () => { disentuh = true; }, { once: true, capture: true });
  let dikawal = !!sw.controller, dimuat = false;
  sw.addEventListener('controllerchange', () => {
    if (!dikawal) { dikawal = true; return; } // pemasangan kali pertama
    if (!dimuat) { dimuat = true; location.reload(); }
  });
  const tawar = (w) => {
    if (!disentuh) { w.postMessage('ambil-alih'); return; }
    toast('Versi baharu dah sedia.', { butang: 'Kemas kini', tindakan: () => w.postMessage('ambil-alih'), lama: 20000 });
  };
  const pantau = (w) => w?.addEventListener('statechange', () => { if (w.state === 'installed' && sw.controller) tawar(w); });
  const reg = await sw.register('sw.js', { updateViaCache: 'none' });
  if (reg.waiting && sw.controller) tawar(reg.waiting);
  pantau(reg.installing);
  reg.addEventListener('updatefound', () => pantau(reg.installing));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
}
