// Skrin pilih lokasi: gerakkan peta satelit, pin di tengah ialah lokasi dipilih.

import { $, h, toast } from './ui.js';
import { gps } from './keadaan.js';
import { pergi, balik, daftar } from './nav.js';
import { cariTempat } from './alamat.js';
import { koordinatCop } from './format.js';
import { TILE_SATELIT, TILE_JALAN, TILE_NAMA } from './peta.js';

let permintaan = null;
let hasil = null;
let peta = null;
let leafletP = null;

export function mintaLokasi(lat, lon) {
  permintaan = { lat, lon };
  pergi('#peta');
}

/** Lokasi yang dipilih (sekali ambil). */
export function hasilLokasi() {
  const x = hasil;
  hasil = null;
  return x;
}

function muatLeaflet() {
  if (window.L) return Promise.resolve();
  if (leafletP) return leafletP;
  leafletP = new Promise((ok, gagal) => {
    document.head.append(h('link', { rel: 'stylesheet', href: 'vendor/leaflet/leaflet.css' }));
    const s = h('script', { src: 'vendor/leaflet/leaflet.js' });
    s.onload = ok;
    s.onerror = () => { leafletP = null; gagal(new Error('Peta tidak dapat dimuat')); };
    document.head.append(s);
  });
  return leafletP;
}

function tunjukKoordinat() {
  const c = peta.getCenter();
  $('#p-koordinat').textContent = koordinatCop(c.lat, c.lng);
}

daftar('peta', {
  async buka() {
    try { await muatLeaflet(); } catch (e) { toast(e.message); return; }
    const L = window.L;
    if (!peta) {
      peta = L.map('p-peta', { zoomControl: true, attributionControl: true, maxZoom: 19 });
      const pilihan = { maxZoom: 19, maxNativeZoom: 18, crossOrigin: true };
      L.tileLayer(TILE_SATELIT, { ...pilihan, attribution: 'Esri, Maxar, Earthstar Geographics' }).addTo(peta);
      L.tileLayer(TILE_JALAN, pilihan).addTo(peta);
      L.tileLayer(TILE_NAMA, pilihan).addTo(peta);
      peta.attributionControl.setPrefix(false);
      peta.on('move', tunjukKoordinat);
    }
    const p = permintaan || {};
    if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) peta.setView([p.lat, p.lon], 17);
    else if (gps.status === 'ada') peta.setView([gps.lat, gps.lon], 17);
    else peta.setView([1.55, 110.6], 9); // Sarawak barat
    setTimeout(() => { peta.invalidateSize(); tunjukKoordinat(); }, 50);
    $('#p-hasil').hidden = true;
    $('#p-cari-teks').value = '';
  },
  tutup() { permintaan = null; },
});

$('#p-guna').addEventListener('click', () => {
  if (!peta) return;
  const c = peta.getCenter();
  hasil = { lat: c.lat, lon: c.lng };
  balik();
});

$('#p-saya').addEventListener('click', () => {
  if (gps.status !== 'ada') { toast('GPS belum dapat.'); return; }
  peta.setView([gps.lat, gps.lon], 18);
});

$('#p-cari').addEventListener('submit', async (e) => {
  e.preventDefault();
  const teks = $('#p-cari-teks').value.trim();
  if (!teks) return;
  $('#p-cari-teks').blur();
  const kotak = $('#p-hasil');
  kotak.replaceChildren(h('button', { disabled: true }, 'Mencari…'));
  kotak.hidden = false;
  try {
    const senarai = await cariTempat(teks);
    if (!senarai.length) { kotak.replaceChildren(h('button', { onclick: () => { kotak.hidden = true; } }, 'Tiada hasil. Cuba nama lain.')); return; }
    kotak.replaceChildren(...senarai.map((s) => h('button', {
      onclick: () => { kotak.hidden = true; peta.setView([s.lat, s.lon], 17); },
    }, s.nama)));
  } catch {
    kotak.replaceChildren(h('button', { onclick: () => { kotak.hidden = true; } }, 'Carian gagal (tiada line?).'));
  }
});
