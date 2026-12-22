// Format tarikh, koordinat dan alamat untuk cop gambar.

export const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai',
  'Ogos', 'September', 'Oktober', 'November', 'Disember'];

const dua = (n) => String(n).padStart(2, '0');

/** "21 Disember 2026 09:36:29" */
export function tarikhCop(ms) {
  const d = new Date(ms);
  return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()} ` +
    `${dua(d.getHours())}:${dua(d.getMinutes())}:${dua(d.getSeconds())}`;
}

/** "1.53877° N, 110.78119° E" */
export function koordinatCop(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '';
  return `${Math.abs(lat).toFixed(5)}° ${lat >= 0 ? 'N' : 'S'}, ` +
    `${Math.abs(lon).toFixed(5)}° ${lon >= 0 ? 'E' : 'W'}`;
}

/** Nilai untuk <input type="datetime-local" step="1"> */
export function keInputMasa(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}T` +
    `${dua(d.getHours())}:${dua(d.getMinutes())}:${dua(d.getSeconds())}`;
}

export function dariInputMasa(v) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/.exec(v || '');
  if (!m) return NaN;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
}

/** Nama fail: KameraGPS_20261221_093629.jpg */
export function namaFail(awalan, ms) {
  const d = new Date(ms);
  return `${awalan}_${d.getFullYear()}${dua(d.getMonth() + 1)}${dua(d.getDate())}_` +
    `${dua(d.getHours())}${dua(d.getMinutes())}${dua(d.getSeconds())}.jpg`;
}

/**
 * Tukar alamat Nominatim kepada 3 baris: jalan, bandar, negeri.
 * Contoh: ["Jalan Sebuyau", "Sebuyau", "Sarawak"]
 */
export function barisAlamat(a) {
  if (!a) return [];
  const pilih = (...k) => k.map((x) => a[x]).find(Boolean) || '';
  const l1 = pilih('road', 'hamlet', 'village', 'suburb', 'neighbourhood', 'quarter');
  const calon2 = ['town', 'city', 'municipality', 'county', 'village', 'suburb']
    .map((x) => a[x]).filter(Boolean);
  const l2 = calon2.find((x) => x !== l1) || '';
  const calon3 = [a.state, a.region, a.city].filter(Boolean);
  const l3 = calon3.find((x) => x !== l2 && x !== l1) || '';
  return [l1, l2, l3].filter(Boolean);
}

/** Jarak (meter) antara dua titik. */
export function jarakMeter(lat1, lon1, lat2, lon2) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
