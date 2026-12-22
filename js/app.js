// Kamera GPS: sambung semua skrin.

import { $, $$, toast, pilihFail, MB, iOS, keGaleri, TETAPAN_IZIN } from './ui.js';
import { daftar, pergi, render, skrinSemasa } from './nav.js';
import {
  VERSI, tetapan, simpanTetapan, gps, mulaGps, bilaGpsBerubah, gpsSegar,
  tray, togolTray, bilaTrayBerubah, alamatSemasa,
} from './keadaan.js';
import {
  mulaKamera, hentiKamera, tukarKamera, togolLampu, tangkap, dataSemasa, lukisLapisan, kameraHidup, mintaIzinGerak,
} from './kamera.js';
import { db, gambarBaru, simpanKeGaleri, janaPenuh, tandaDisimpan, importFail } from './simpanan.js';
import { editGiliran } from './edit.js';
import { koordinatCop } from './format.js';
import './gambar.js';
import './report.js';
import './petapilih.js';
import './potong.js';

// ---------- Skrin kamera ----------
daftar('kamera', {
  async buka() { await mulaKamera(); lukisLapisan(); },
  tutup() { hentiKamera(); },
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) hentiKamera();
  else if (skrinSemasa() === 'kamera' && !kameraHidup()) mulaKamera();
});

function kemasGps() {
  const b = $('#b-gps'), t = $('#gps-teks');
  b.className = 'cip';
  if (gps.status === 'ada') {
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
bilaGpsBerubah(() => { kemasGps(); if (skrinSemasa() === 'kamera') lukisLapisan(); });

$('#b-gps').addEventListener('click', () => {
  if (gps.status === 'ada') {
    const alamat = gps.alamat.length ? gps.alamat.join(', ') : 'alamat belum dapat (perlu line internet)';
    toast(`Ketepatan ±${Math.round(gps.ketepatan)} m. ${koordinatCop(gps.lat, gps.lon)}. ${alamat}.`, { lama: 6000 });
  } else if (gps.status === 'tolak') {
    toast(`Lokasi ditolak. Benarkan lokasi dalam ${TETAPAN_IZIN}, kemudian buka semula app.`, { lama: 9000 });
  } else {
    toast('Sedang mencari GPS. Pastikan Lokasi telefon dihidupkan dan cuba di kawasan terbuka.', { lama: 6000 });
  }
});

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
  if (Number.isFinite(data.lat) && !data.alamat.length) data.alamat = await alamatSemasa(2500);
  const semak = tetapan.selepas === 'semak';
  const item = await gambarBaru(blob, data, 'kamera', {}, semak);
  const masuk = togolTray(item.id, true);
  if (semak) {
    pergi(`#edit/${item.id}`);
    return;
  }
  let tambahan = '';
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
  for (const f of fail) {
    try {
      const it = await importFail(f, lalai, ganti);
      ids.push(it.id);
      togolTray(it.id, true);
    } catch {
      toast(`"${f.name}" tidak dapat dibuka. Format HEIC tidak disokong; tukar kamera telefon ke JPEG.`);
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

const ujianLokal = ['localhost', '127.0.0.1'].includes(location.hostname) && !location.search.includes('sw');
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !ujianLokal) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
