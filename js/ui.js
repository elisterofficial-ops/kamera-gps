// Bantuan antara muka: pilih elemen, toast, kotak soalan, simpan/kongsi fail.

export const $ = (s, el = document) => el.querySelector(s);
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

/** Buka senarai kongsi Android (pilih WhatsApp). Pulangkan 'dikongsi' | 'batal' | 'tiada'. */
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
