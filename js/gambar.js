// Skrin Semua gambar: lihat, edit, pilih untuk report, atau padam.

import { $, h, toast, tanya, MB } from './ui.js';
import { db, lupakan, tungguTulis } from './simpanan.js';
import { BULAN } from './format.js';
import { tray, togolTray, setTray } from './keadaan.js';
import { pergi, balik, daftar } from './nav.js';

let mod = 'biasa'; // biasa | report | padam
let senarai = [];
const dipadam = new Set();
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
    } else if (mod === 'padam') {
      tanda = h('span', { class: 'tanda' }, dipadam.has(it.id) ? '✓' : '');
      if (dipadam.has(it.id)) kelas += ' dipilih';
    }
    const d = new Date(it.data.masa || it.dibuat);
    anak.push(h('button', { class: kelas, onclick: () => tekan(it) },
      h('img', { src: url(it), alt: '', loading: 'lazy' }),
      tanda,
      h('span', { class: 'masa' }, `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)));
  }
  grid.replaceChildren(...anak);
  $('#g-kosong').hidden = senarai.length > 0;

  const tajuk = { biasa: 'Semua gambar', report: 'Pilih untuk report', padam: 'Pilih untuk padam' }[mod];
  $('#g-tajuk').textContent = tajuk;
  $('#g-mod').textContent = mod === 'biasa' ? 'Padam…' : '';
  $('#g-mod').hidden = mod !== 'biasa' || !senarai.length;
  $('#g-bawah').hidden = mod === 'biasa';
  $('#g-padam').hidden = mod !== 'padam';
  $('#g-padam').textContent = `Padam (${dipadam.size})`;
  $('#g-padam').disabled = !dipadam.size;
  $('#g-siap').textContent = mod === 'report' ? `Siap (${tray.length}/6)` : 'Batal';
}

function tekan(it) {
  if (mod === 'biasa') { pergi(`#edit/${it.id}`); return; }
  if (mod === 'report') {
    if (!togolTray(it.id)) toast('Report boleh ada 6 gambar saja.');
  } else if (dipadam.has(it.id)) dipadam.delete(it.id);
  else dipadam.add(it.id);
  lukis();
}

async function info() {
  const bil = senarai.length;
  const saiz = senarai.reduce((j, it) => j + (it.asal?.size || 0) + (it.kecil?.size || 0), 0);
  $('#g-info').textContent = bil ? `${bil} gambar disimpan dalam app (${MB(saiz)}).` : '';
}

daftar('gambar', {
  async buka(_, q) {
    mod = q.get('pilih') ? 'report' : 'biasa';
    dipadam.clear();
    await tungguTulis();
    senarai = await db.semua('gambar');
    lukis();
    info();
  },
});

$('#g-mod').addEventListener('click', () => { mod = 'padam'; dipadam.clear(); lukis(); });

$('#g-siap').addEventListener('click', () => {
  if (mod === 'report') { balik(); return; }
  mod = 'biasa'; dipadam.clear(); lukis();
});

$('#g-padam').addEventListener('click', async () => {
  const n = dipadam.size;
  if (!n) return;
  if (!await tanya(`Padam ${n} gambar dari app?\nSalinan yang dah disimpan dalam galeri tidak terjejas.`, { ya: 'Padam', bahaya: true })) return;
  for (const id of dipadam) { await db.padam('gambar', id); lupakan(id); }
  setTray(tray.filter((id) => !dipadam.has(id)));
  senarai = senarai.filter((it) => !dipadam.has(it.id));
  dipadam.clear();
  mod = 'biasa';
  lukis();
  info();
  toast(`${n} gambar dipadam.`);
});
