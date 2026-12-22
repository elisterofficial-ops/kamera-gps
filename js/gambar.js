// Skrin Semua gambar: lihat, edit, pilih untuk report, simpan beberapa ke galeri, atau padam.

import { $, h, toast, tanya, pilih, MB, keGaleri } from './ui.js';
import { db, lupakan, tungguTulis, janaPenuh, tandaDisimpan } from './simpanan.js';
import { BULAN } from './format.js';
import { tray, togolTray, setTray } from './keadaan.js';
import { pergi, balik, daftar } from './nav.js';

let mod = 'biasa'; // biasa | report | padam | simpan
let senarai = [];
const dipilih = new Set();
const urlKecil = new Map();

function url(it) {
  if (!it.kecil) return '';
  if (!urlKecil.has(it.id) || urlKecil.get(it.id).saiz !== it.kecil.size) {
    if (urlKecil.has(it.id)) URL.revokeObjectURL(urlKecil.get(it.id).url);
    urlKecil.set(it.id, { url: URL.createObjectURL(it.kecil), saiz: it.kecil.size });
  }
  return urlKecil.get(it.id).url;
}

function labelHari(ms) {
  const d = new Date(ms), hari = new Date();
  const sama = (a, b) => a.toDateString() === b.toDateString();
  if (sama(d, hari)) return 'Hari ini';
  const sem = new Date(); sem.setDate(sem.getDate() - 1);
  if (sama(d, sem)) return 'Semalam';
  return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
}

function lukis() {
  const grid = $('#g-grid');
  const anak = [];
  let hariLepas = '';
  for (const it of senarai) {
    const hari = labelHari(it.dibuat);
    if (hari !== hariLepas) { anak.push(h('div', { class: 'grid-tajuk' }, hari)); hariLepas = hari; }
    let tanda = null, kelas = 'sel';
    if (mod === 'report') {
      const pos = tray.indexOf(it.id);
      tanda = h('span', { class: 'tanda' }, pos >= 0 ? String(pos + 1) : '');
      if (pos >= 0) kelas += ' dipilih';
    } else if (mod === 'padam' || mod === 'simpan') {
      tanda = h('span', { class: 'tanda' }, dipilih.has(it.id) ? '✓' : '');
      if (dipilih.has(it.id)) kelas += ' dipilih';
    }
    const d = new Date(it.data.masa || it.dibuat);
    anak.push(h('button', { class: kelas, onclick: () => tekan(it) },
      h('img', { src: url(it), alt: '', loading: 'lazy' }),
      tanda,
      h('span', { class: 'masa' }, `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)));
  }
  grid.replaceChildren(...anak);
  $('#g-kosong').hidden = senarai.length > 0;

  const tajuk = {
    biasa: 'Semua gambar', report: 'Pilih untuk report', padam: 'Pilih untuk padam', simpan: 'Pilih untuk simpan',
  }[mod];
  $('#g-tajuk').textContent = tajuk;
  $('#g-mod').textContent = mod === 'biasa' ? 'Pilih…' : '';
  $('#g-mod').hidden = mod !== 'biasa' || !senarai.length;
  $('#g-bawah').hidden = mod === 'biasa';
  const b = $('#g-padam');
  b.hidden = mod !== 'padam' && mod !== 'simpan';
  b.className = mod === 'simpan' ? 'utama' : 'bahaya';
  b.textContent = `${mod === 'simpan' ? 'Simpan ke galeri' : 'Padam'} (${dipilih.size})`;
  b.disabled = !dipilih.size;
  $('#g-siap').textContent = mod === 'report' ? `Siap (${tray.length}/6)` : 'Batal';
}

function tekan(it) {
  if (mod === 'biasa') { pergi(`#edit/${it.id}`); return; }
  if (mod === 'report') {
    if (!togolTray(it.id)) toast('Report boleh ada 6 gambar saja.');
  } else if (dipilih.has(it.id)) dipilih.delete(it.id);
  else dipilih.add(it.id);
  lukis();
}

async function info() {
  const bil = senarai.length;
  const saiz = senarai.reduce((j, it) => j + (it.saizAsal || it.asal?.size || 0) + (it.kecil?.size || 0), 0);
  $('#g-info').textContent = bil ? `${bil} gambar disimpan dalam app (${MB(saiz)}).` : '';
}

daftar('gambar', {
  async buka(_, q) {
    mod = q.get('pilih') ? 'report' : 'biasa';
    dipilih.clear();
    await tungguTulis();
    senarai = await db.semua('gambar');
    lukis();
    info();
  },
});

$('#g-mod').addEventListener('click', async () => {
  const m = await pilih('Pilih beberapa gambar untuk:', [
    { label: 'Simpan ke galeri', nilai: 'simpan', kelas: 'utama' },
    { label: 'Padam dari app', nilai: 'padam', kelas: 'bahaya' },
    { label: 'Batal', nilai: null },
  ]);
  if (!m) return;
  mod = m;
  dipilih.clear();
  // Untuk simpan: pilih siap-siap gambar yang belum masuk galeri.
  if (m === 'simpan') senarai.filter((it) => !it.disimpan).forEach((it) => dipilih.add(it.id));
  lukis();
});

$('#g-siap').addEventListener('click', () => {
  if (mod === 'report') { balik(); return; }
  mod = 'biasa'; dipilih.clear(); lukis();
});

async function simpanDipilih() {
  const pilihan = senarai.filter((it) => dipilih.has(it.id));
  const b = $('#g-padam');
  b.disabled = true;
  const fail = [];
  try {
    for (const [i, it] of pilihan.entries()) {
      b.textContent = `Menyediakan ${i + 1}/${pilihan.length}…`;
      fail.push(await janaPenuh(it));
    }
  } catch (e) {
    toast(`Gagal sediakan gambar: ${e.message}`);
    lukis();
    return;
  }
  b.textContent = 'Menyimpan…';
  const hasil = await keGaleri(fail);
  if (hasil !== 'disimpan') { lukis(); return; }
  for (const it of pilihan) await tandaDisimpan(it);
  dipilih.clear();
  mod = 'biasa';
  lukis();
  toast(`${pilihan.length} gambar disimpan ke galeri.`);
}

$('#g-padam').addEventListener('click', async () => {
  if (mod === 'simpan') { await simpanDipilih(); return; }
  const n = dipilih.size;
  if (!n) return;
  if (!await tanya(`Padam ${n} gambar dari app?\nSalinan yang dah disimpan dalam galeri tidak terjejas.`, { ya: 'Padam', bahaya: true })) return;
  for (const id of dipilih) { await db.padam('gambar', id); lupakan(id); }
  setTray(tray.filter((id) => !dipilih.has(id)));
  senarai = senarai.filter((it) => !dipilih.has(it.id));
  dipilih.clear();
  mod = 'biasa';
  lukis();
  info();
  toast(`${n} gambar dipadam.`);
});
