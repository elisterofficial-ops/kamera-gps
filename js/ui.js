// Bantuan antara muka: pilih elemen, toast, kotak soalan, simpan/kongsi fail.

export const $ = (s, el = document) => el.querySelector(s);

/** iPhone / iPad (iPad baharu mengaku Mac, tapi ada skrin sentuh). */
export const iOS = /iP(hone|ad|od)/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Tempat tetapan kebenaran, ikut jenis telefon. */
export const TETAPAN_IZIN = iOS
  ? 'Tetapan iPhone > Privasi > Perkhidmatan Lokasi / Kamera (Safari), atau tekan "aA" di bar alamat Safari'
  : 'tetapan Chrome > Tetapan tapak';
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function h(tag, attr = {}, ...anak) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const a of anak.flat()) if (a != null) el.append(a.nodeType ? a : document.createTextNode(a));
  return el;
}

let tToast;
export function toast(mesej, { butang, tindakan, lama = 3500 } = {}) {
  const el = $('#toast');
  el.replaceChildren(h('span', {}, mesej));
  if (butang) {
    el.append(h('button', { onclick: () => { el.hidden = true; tindakan?.(); } }, butang));
    lama = Math.max(lama, 7000);
  }
  el.hidden = false;
  clearTimeout(tToast);
  tToast = setTimeout(() => { el.hidden = true; }, lama);
}

/** Kotak soalan Ya/Tidak. Pulangkan Promise<boolean>. */
export function tanya(soalan, { ya = 'Ya', tidak = 'Batal', bahaya = false } = {}) {
  return new Promise((ok) => {
    const d = $('#dialog');
    d.replaceChildren(
      h('p', {}, soalan),
      h('div', { class: 'dialog-butang' },
        h('button', { class: 'sekunder', onclick: () => { d.close(); ok(false); } }, tidak),
        h('button', { class: bahaya ? 'bahaya' : 'utama', onclick: () => { d.close(); ok(true); } }, ya)),
    );
    d.onclose = () => ok(false);
    d.showModal();
  });
}

/** Kotak dengan beberapa pilihan. pilihan: [{ label, nilai, kelas }]. Pulangkan nilai atau null. */
export function pilih(soalan, pilihan) {
  return new Promise((ok) => {
    const d = $('#dialog');
    let jawapan = null;
    d.replaceChildren(
      h('p', {}, soalan),
      h('div', { class: 'dialog-butang tegak' },
        ...pilihan.map((p) => h('button', {
          class: p.kelas || 'sekunder',
          onclick: () => { jawapan = p.nilai; d.close(); },
        }, p.label))),
    );
    d.onclose = () => ok(jawapan);
    d.showModal();
  });
}

/** Muat turun fail (pada Android masuk folder Download, nampak dalam galeri). */
export function muatTurun(blob, nama) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nama });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * Simpan gambar ke galeri telefon. senarai: [{ blob, nama }].
 * Android: muat turun (masuk album Download). iPhone: buka senarai kongsi, pilih "Simpan Imej".
 * Pulangkan 'disimpan' | 'batal'.
 */
export async function keGaleri(senarai) {
  const muat = () => { senarai.forEach((f) => muatTurun(f.blob, f.nama)); return 'disimpan'; };
  if (!iOS) return muat();
  const fail = senarai.map((f) => new File([f.blob], f.nama, { type: 'image/jpeg' }));
  if (!navigator.canShare?.({ files: fail })) return muat();
  const kongsiSemua = () => navigator.share({ files: fail }).then(() => 'disimpan', (e) => {
    if (e.name === 'NotAllowedError') return 'tekan-lagi';
    return 'batal';
  });
  const r = await kongsiSemua();
  if (r !== 'tekan-lagi') return r;
  // Masa tekan butang dah tamat semasa gambar disediakan: minta tekan sekali lagi.
  return new Promise((ok) => {
    const d = $('#dialog');
    let tekan = false;
    const apa = fail.length > 1 ? `${fail.length} gambar` : 'Gambar';
    d.replaceChildren(
      h('p', {}, `${apa} dah sedia. Tekan Simpan, kemudian pilih "Simpan Imej" (Save Image).`),
      h('div', { class: 'dialog-butang' },
        h('button', { class: 'sekunder', onclick: () => d.close() }, 'Batal'),
        h('button', {
          class: 'utama',
          onclick: () => { tekan = true; const p = kongsiSemua(); d.close(); p.then(ok); },
        }, 'Simpan')),
    );
    d.onclose = () => { if (!tekan) ok('batal'); };
    d.showModal();
  });
}

/** Buka senarai kongsi telefon (pilih WhatsApp). Pulangkan 'dikongsi' | 'batal' | 'tekan-lagi' | 'tiada'. */
export async function kongsi(blob, nama) {
  const fail = new File([blob], nama, { type: 'image/jpeg' });
  if (!navigator.canShare || !navigator.canShare({ files: [fail] })) return 'tiada';
  try {
    await navigator.share({ files: [fail] });
    return 'dikongsi';
  } catch (e) {
    if (e.name === 'AbortError') return 'batal';
    if (e.name === 'NotAllowedError') return 'tekan-lagi';
    throw e;
  }
}

export function pilihFail({ banyak = false, kamera = false } = {}) {
  return new Promise((ok) => {
    const inp = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
    if (banyak) inp.multiple = true;
    if (kamera) inp.setAttribute('capture', 'environment');
    document.body.append(inp);
    inp.addEventListener('change', () => { ok([...inp.files]); inp.remove(); });
    inp.addEventListener('cancel', () => { ok([]); inp.remove(); });
    inp.click();
  });
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const MB = (b) => `${(b / 1048576).toFixed(b > 104857600 ? 0 : 1)} MB`;
