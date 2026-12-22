// Baca dan tulis EXIF (masa + GPS) dalam fail JPEG.

/** Baca masa asal dan GPS dari JPEG. Pulangkan { masa, lat, lon } (yang ada saja). */
export function bacaExif(buf) {
  const v = new DataView(buf);
  const hasil = {};
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return hasil;
  let p = 2;
  while (p + 4 <= v.byteLength) {
    if (v.getUint8(p) !== 0xff) break;
    const jenis = v.getUint8(p + 1);
    const pjg = v.getUint16(p + 2);
    if (jenis === 0xda || jenis === 0xd9) break;
    if (jenis === 0xe1 && p + 10 <= v.byteLength &&
        v.getUint32(p + 4) === 0x45786966 && v.getUint16(p + 8) === 0) {
      try { bacaTiff(v, p + 10, hasil); } catch { /* EXIF rosak */ }
      break;
    }
    p += 2 + pjg;
  }
  return hasil;
}

function bacaTiff(v, t, hasil) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = (o) => v.getUint16(t + o, le);
  const u32 = (o) => v.getUint32(t + o, le);
  const ifd = (o) => {
    const n = u16(o), m = {};
    for (let i = 0; i < n; i++) {
      const e = o + 2 + i * 12;
      m[u16(e)] = { jenis: u16(e + 2), bil: u32(e + 4), e };
    }
    return m;
  };
  const nilaiOff = (en) => {
    const saiz = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }[en.jenis] * en.bil;
    return saiz <= 4 ? en.e + 8 : u32(en.e + 8);
  };
  const ascii = (en) => {
    const o = nilaiOff(en);
    let s = '';
    for (let i = 0; i < en.bil; i++) {
      const c = v.getUint8(t + o + i);
      if (!c) break;
      s += String.fromCharCode(c);
    }
    return s;
  };
  const rasional = (en) => {
    const o = nilaiOff(en), r = [];
    for (let i = 0; i < en.bil; i++) {
      const a = u32(o + i * 8), b = u32(o + i * 8 + 4);
      r.push(b ? a / b : 0);
    }
    return r;
  };

  const ifd0 = ifd(u32(4));
  let teksMasa = ifd0[0x0132] ? ascii(ifd0[0x0132]) : '';
  if (ifd0[0x8769]) {
    const ex = ifd(u32(ifd0[0x8769].e + 8));
    if (ex[0x9003]) teksMasa = ascii(ex[0x9003]) || teksMasa;
  }
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(teksMasa);
  if (m) {
    const ms = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    if (Number.isFinite(ms) && +m[1] > 1990) hasil.masa = ms;
  }
  if (ifd0[0x8825]) {
    const g = ifd(u32(ifd0[0x8825].e + 8));
    if (g[2] && g[4]) {
      const dms = (a) => a[0] + (a[1] || 0) / 60 + (a[2] || 0) / 3600;
      let lat = dms(rasional(g[2])), lon = dms(rasional(g[4]));
      if (g[1] && ascii(g[1]).toUpperCase() === 'S') lat = -lat;
      if (g[3] && ascii(g[3]).toUpperCase() === 'W') lon = -lon;
      if ((lat || lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        hasil.lat = lat; hasil.lon = lon;
      }
    }
  }
}

// ---------- Tulis ----------

const enc = new TextEncoder();
const dua = (n) => String(n).padStart(2, '0');

function masaExif(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}:${dua(d.getMonth() + 1)}:${dua(d.getDate())} ` +
    `${dua(d.getHours())}:${dua(d.getMinutes())}:${dua(d.getSeconds())}`;
}

const ascii = (tag, s) => { const b = enc.encode(s + '\0'); return { tag, jenis: 2, bil: b.length, b }; };
const long = (tag, n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return { tag, jenis: 4, bil: 1, b }; };
const bait = (tag, arr) => ({ tag, jenis: 1, bil: arr.length, b: Uint8Array.from(arr) });
function rasional(tag, pasangan) {
  const b = new Uint8Array(8 * pasangan.length), dv = new DataView(b.buffer);
  pasangan.forEach(([a, c], i) => { dv.setUint32(i * 8, a, true); dv.setUint32(i * 8 + 4, c, true); });
  return { tag, jenis: 5, bil: pasangan.length, b };
}
function dms(nilai) {
  const a = Math.abs(nilai);
  let d = Math.floor(a);
  let m = Math.floor((a - d) * 60);
  let s = Math.round(((a - d) * 60 - m) * 60 * 1000);
  if (s >= 60000) { s -= 60000; m += 1; }
  if (m >= 60) { m -= 60; d += 1; }
  return [[d, 1], [m, 1], [s, 1000]];
}

const saizIfd = (en) => 2 + en.length * 12 + 4 +
  en.reduce((j, e) => j + (e.b.length > 4 ? e.b.length + (e.b.length % 2) : 0), 0);

function tulisIfd(dv, u8, mula, en) {
  let p = mula;
  dv.setUint16(p, en.length, true); p += 2;
  let data = mula + 2 + en.length * 12 + 4;
  for (const e of en) {
    dv.setUint16(p, e.tag, true);
    dv.setUint16(p + 2, e.jenis, true);
    dv.setUint32(p + 4, e.bil, true);
    if (e.b.length <= 4) u8.set(e.b, p + 8);
    else { dv.setUint32(p + 8, data, true); u8.set(e.b, data); data += e.b.length + (e.b.length % 2); }
    p += 12;
  }
  dv.setUint32(p, 0, true);
}

/** Masukkan EXIF (masa + GPS) ke dalam JPEG dari canvas. Pulangkan Blob baharu. */
export async function tulisExif(blob, { masa, lat, lon }) {
  const asal = new Uint8Array(await blob.arrayBuffer());
  if (asal[0] !== 0xff || asal[1] !== 0xd8) return blob;
  const adaGps = Number.isFinite(lat) && Number.isFinite(lon);
  const teksMasa = masaExif(Number.isFinite(masa) ? masa : Date.now());

  const ifd0 = [ascii(0x0131, 'Kamera GPS'), ascii(0x0132, teksMasa), long(0x8769, 0)];
  if (adaGps) ifd0.push(long(0x8825, 0));
  const exif = [ascii(0x9003, teksMasa), ascii(0x9004, teksMasa)];
  const gps = adaGps ? [
    bait(0x0000, [2, 3, 0, 0]),
    ascii(0x0001, lat >= 0 ? 'N' : 'S'), rasional(0x0002, dms(lat)),
    ascii(0x0003, lon >= 0 ? 'E' : 'W'), rasional(0x0004, dms(lon)),
  ] : [];

  const off0 = 8;
  const offEx = off0 + saizIfd(ifd0);
  const offGps = offEx + saizIfd(exif);
  ifd0[2] = long(0x8769, offEx);
  if (adaGps) ifd0[3] = long(0x8825, offGps);
  const pjgTiff = offGps + (adaGps ? saizIfd(gps) : 0);

  const tiff = new Uint8Array(pjgTiff);
  const dv = new DataView(tiff.buffer);
  tiff.set([0x49, 0x49, 0x2a, 0x00]);
  dv.setUint32(4, off0, true);
  tulisIfd(dv, tiff, off0, ifd0);
  tulisIfd(dv, tiff, offEx, exif);
  if (adaGps) tulisIfd(dv, tiff, offGps, gps);

  const app1 = new Uint8Array(4 + 6 + pjgTiff);
  const pjgSeg = app1.length - 2;
  app1.set([0xff, 0xe1, pjgSeg >> 8, pjgSeg & 0xff, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  app1.set(tiff, 10);

  return new Blob([asal.subarray(0, 2), app1, asal.subarray(2)], { type: 'image/jpeg' });
}
