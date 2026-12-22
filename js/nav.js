// Navigasi antara skrin guna hash (#kamera, #gambar, #edit/<id>, #report ...).
// Butang Back Android bergerak antara skrin dalam app.

import { $$ } from './ui.js';

const skrin = new Map();
let semasa = null;

export function daftar(nama, obj) { skrin.set(nama, obj); }

function urai(hash) {
  const [jalan, q = ''] = (hash || '').replace(/^#/, '').split('?');
  const [nama = 'kamera', ...param] = jalan.split('/');
  return { nama: skrin.has(nama) ? nama : 'kamera', param, q: new URLSearchParams(q) };
}

export function pergi(hash, { ganti = false } = {}) {
  const st = { dalamApp: true };
  if (ganti) history.replaceState(st, '', hash);
  else history.pushState(st, '', hash);
  render();
}

export function balik() {
  if (history.state?.dalamApp) history.back();
  else pergi('#kamera', { ganti: true });
}

export async function render() {
  const r = urai(location.hash);
  if (!skrin.has(r.nama)) return; // app belum siap dimuat
  if (semasa && semasa.nama !== r.nama) await skrin.get(semasa.nama)?.tutup?.();
  $$('.skrin').forEach((s) => s.classList.toggle('aktif', s.id === `s-${r.nama}`));
  semasa = r;
  window.scrollTo(0, 0);
  const el = document.getElementById(`s-${r.nama}`);
  if (el) el.scrollTop = 0;
  await skrin.get(r.nama).buka?.(r.param, r.q);
}

export const skrinSemasa = () => semasa?.nama;

window.addEventListener('popstate', render);
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-balik]')) balik();
});
