/**
 * Lee las hojas de un fichero de un banco: .xlsx, .xls, una tabla HTML con nombre de Excel (algunos bancos lo hacen) o CSV.
 * Solo saca texto: los números llegan con dos decimales y las fechas como AAAA-MM-DD. No sirve como lector general de Excel.
 */
import { parseCsv } from './csv.js';

/** @typedef {string[][]} Sheet filas de celdas; las vacías, como texto vacío */
export const UNREADABLE = 'No se puede leer este fichero. Ábrelo con Excel o LibreOffice, guárdalo como .xlsx o .csv y prueba con ese';
const MAX = 60_000_000, DAY = 864e5;

/** @param {number} serial @param {boolean} [mac] fechas contadas desde 1904 */
const dateText = (serial, mac = false) => { const d = new Date(Date.UTC(1899, 11, 30) + Math.round((serial + (mac ? 1462 : 0)) * DAY / 1000) * 1000).toISOString(); return serial % 1 ? `${d.slice(0, 10)} ${d.slice(11, 19)}` : d.slice(0, 10); };
const numberText = (/** @type {number} */ n) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
/** ¿El formato de una celda es de fecha? Sin contar lo que va entre comillas, corchetes o tras una barra. @param {number} id @param {string | undefined} custom */
const isDateFormat = (id, custom) => (custom === undefined ? (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) : /[dy]/i.test(custom.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')));
/** Celdas sueltas en su sitio. @param {Map<number, Map<number, string>>} cells @returns {Sheet} */
const gridOf = (cells) => [...cells.keys()].sort((a, b) => a - b).map((r) => { const c = /** @type {Map<number, string>} */ (cells.get(r)); return Array.from({ length: Math.max(...c.keys()) + 1 }, (_, i) => c.get(i) ?? ''); });

// ---------- .xlsx: un ZIP con XML dentro ----------
/** @param {Uint8Array} b @returns {Promise<Map<string, string>>} los ficheros XML del ZIP */
async function unzip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Map(); let end = b.length - 22; while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  for (let i = 0, p = v.getUint32(end + 16, true), n = v.getUint16(end + 10, true), total = 0; i < n; i++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), len = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + len));
    if ((total += v.getUint32(p + 24, true)) > MAX) throw new Error('demasiado grande');
    if (/\.xml$/i.test(name)) { const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), data = /** @type {Uint8Array<ArrayBuffer>} */ (b.slice(from, from + size)); out.set(name.replace(/^\//, ''), method ? await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(data)); }
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
/** @type {Record<string, string>} */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€' };
const decode = (/** @type {string} */ s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITIES[name.toLowerCase()] ?? all)));
/** Etiquetas con un nombre, con sus atributos y su contenido. @param {string} xml @param {string} name */
const tagsIn = (xml, name) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}(?=[\\s/>])([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}\\s*>)`, 'gi'))].map((m) => ({ attrs: m[1], body: m[2] ?? '' }));
const attr = (/** @type {string} */ attrs, /** @type {string} */ name) => new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`, 'i').exec(attrs)?.[1];
const textIn = (/** @type {string} */ xml) => tagsIn(xml.replace(/<(\w+:)?rPh\b[\s\S]*?<\/(\w+:)?rPh>/g, ''), 't').map((t) => decode(t.body)).join('');
/** @param {Uint8Array} b @returns {Promise<Sheet[]>} */
async function readXlsx(b) {
  const files = await unzip(b), get = (/** @type {string} */ n) => files.get(`xl/${n}.xml`) ?? '', shared = tagsIn(get('sharedStrings'), 'si').map((s) => textIn(s.body)), styles = get('styles'), mac = /date1904\s*=\s*"(1|true)"/.test(get('workbook'));
  const custom = new Map(tagsIn(styles, 'numFmt').map((f) => [attr(f.attrs, 'numFmtId'), decode(attr(f.attrs, 'formatCode') ?? '')])), dates = tagsIn(tagsIn(styles, 'cellXfs')[0]?.body ?? '', 'xf').map((x) => { const id = attr(x.attrs, 'numFmtId') ?? '0'; return isDateFormat(Number(id), custom.get(id)); });
  return [...files].filter(([n]) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort(([a], [z]) => a.localeCompare(z, 'en', { numeric: true })).map(([, xml]) => tagsIn(xml, 'row').map((row) => {
    /** @type {string[]} */
    const out = []; let col = -1;
    for (const c of tagsIn(row.body, 'c')) {
      const ref = /^[A-Z]+/.exec(attr(c.attrs, 'r') ?? '')?.[0]; col = ref ? [...ref].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : col + 1; while (out.length < col) out.push('');
      const type = attr(c.attrs, 't'), v = decode(tagsIn(c.body, 'v')[0]?.body ?? '');
      out[col] = type === 's' ? (shared[Number(v)] ?? '') : type === 'inlineStr' ? textIn(c.body) : v === '' || (type && type !== 'n') ? v : dates[Number(attr(c.attrs, 's') ?? 0)] ? dateText(Number(v), mac) : numberText(Number(v));
    }
    return out;
  }));
}

// ---------- .xls: el formato binario de Excel 97-2003 (BIFF8) dentro de un contenedor OLE ----------
/** Saca del contenedor el libro. @param {Uint8Array} b */
function workbookOf(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = (/** @type {number} */ p) => v.getUint32(p, true), size = 1 << v.getUint16(30, true), small = 1 << v.getUint16(32, true), LAST = 0xfffffffa;
  const sector = (/** @type {number} */ n) => (n + 1) * size, join = (/** @type {Uint8Array[]} */ l) => { const out = new Uint8Array(l.reduce((a, x) => a + x.length, 0)); let p = 0; for (const x of l) { out.set(x, p); p += x.length; } return out; };
  const fatAt = /** @type {number[]} */ ([]), fat = /** @type {number[]} */ ([]);
  for (let i = 0; i < 109; i++) fatAt.push(u32(76 + i * 4));
  for (let n = u32(68), k = 0; n < LAST && k < 1000; k++) { const p = sector(n); for (let i = 0; i < size / 4 - 1; i++) fatAt.push(u32(p + i * 4)); n = u32(p + size - 4); }
  for (const n of fatAt) if (n < LAST) for (let i = 0; i < size / 4; i++) fat.push(u32(sector(n) + i * 4));
  /** @param {number} n @param {number[]} table @param {(n: number) => Uint8Array} at */
  const chain = (n, table, at) => { const l = []; for (; n < LAST && l.length <= table.length; n = table[n] ?? LAST) l.push(at(n)); return join(l); };
  const big = (/** @type {number} */ n) => chain(n, fat, (k) => b.subarray(sector(k), sector(k) + size)), dir = big(u32(48)), d = new DataView(dir.buffer);
  const entries = Array.from({ length: dir.length / 128 }, (_, i) => { const p = i * 128, len = Math.max(0, d.getUint16(p + 64, true) - 2); return { name: String.fromCharCode(...Array.from({ length: len / 2 }, (_x, k) => d.getUint16(p + k * 2, true))), start: d.getUint32(p + 116, true), size: d.getUint32(p + 120, true) }; });
  const book = entries.find((e) => e.name === 'Workbook'); if (!book) throw new Error('sin libro');
  if (book.size >= u32(56)) return big(book.start).subarray(0, book.size);
  const mini = big(entries[0].start), m = big(u32(60)), mv = new DataView(m.buffer), table = Array.from({ length: m.length / 4 }, (_, i) => mv.getUint32(i * 4, true));
  return chain(book.start, table, (k) => mini.subarray(k * small, (k + 1) * small)).subarray(0, book.size);
}
/** Textos que comparten las celdas. Un texto puede seguir en el registro siguiente, que entonces empieza diciendo cómo van sus letras. @param {Uint8Array[]} parts */
function sharedTexts(parts) {
  let p = 0, i = 0; const next = () => { p++; i = 0; }, byte = () => { while (i >= parts[p].length) next(); return parts[p][i++]; }, u16 = () => byte() | (byte() << 8), u32 = () => u16() + u16() * 65536;
  u32(); const count = u32(), out = [];
  for (let k = 0; k < count; k++) {
    let n = u16(), wide = 0, s = ''; const flags = byte(), rich = flags & 8 ? u16() : 0, extra = flags & 4 ? u32() : 0; wide = flags & 1;
    while (n-- > 0) { if (i >= parts[p].length) { next(); wide = byte() & 1; } s += String.fromCharCode(wide ? u16() : byte()); }
    for (let skip = rich * 4 + extra; skip > 0; skip--) byte();
    out.push(s);
  }
  return out;
}
/** @param {Uint8Array} file @returns {Sheet[]} */
function readXls(file) {
  const b = workbookOf(file), v = new DataView(b.buffer, b.byteOffset, b.byteLength), u16 = (/** @type {number} */ p) => v.getUint16(p, true), text = (/** @type {number} */ p) => { const n = u16(p), wide = b[p + 2] & 1; return String.fromCharCode(...Array.from({ length: n }, (_, i) => (wide ? u16(p + 3 + i * 2) : b[p + 3 + i]))); };
  /** Número comprimido: entero o los 30 bits altos de un decimal, quizá multiplicado por cien. @param {number} p */
  const rk = (p) => { const r = v.getInt32(p, true); let n = r >> 2; if (!(r & 2)) { const f = new DataView(new ArrayBuffer(8)); f.setInt32(4, r & ~3, true); n = f.getFloat64(0, true); } return r & 1 ? n / 100 : n; };
  /** @type {string[]} */
  let shared = []; let mac = false, /** @type {[number, number] | null} */ pending = null;
  const formats = new Map(), /** @type {number[]} */ styles = [], /** @type {Map<number, Map<number, string>>[]} */ sheets = [];
  const put = (/** @type {number} */ r, /** @type {number} */ c, /** @type {string} */ s) => { const cells = sheets.at(-1); if (cells) cells.set(r, (cells.get(r) ?? new Map()).set(c, s)); };
  const num = (/** @type {number} */ style, /** @type {number} */ n) => (isDateFormat(styles[style] ?? 0, formats.get(styles[style])) ? dateText(n, mac) : numberText(n));
  for (let p = 0; p + 4 <= b.length;) {
    const id = u16(p), len = u16(p + 2), at = p + 4; p = at + len;
    if (id === 0x809) { if (u16(at) !== 0x600) throw new Error('versión antigua'); if (u16(at + 2) === 0x10) sheets.push(new Map()); }
    else if (id === 0x2f) throw new Error('con contraseña');
    else if (id === 0x22) mac = u16(at) === 1;
    else if (id === 0x41e) formats.set(u16(at), text(at + 2));
    else if (id === 0xe0) styles.push(u16(at + 2));
    else if (id === 0xfc) { const parts = [b.subarray(at, p)]; while (p + 4 <= b.length && u16(p) === 0x3c) { const n = u16(p + 2); parts.push(b.subarray(p + 4, p + 4 + n)); p += 4 + n; } shared = sharedTexts(parts); }
    else if (id === 0xfd) put(u16(at), u16(at + 2), shared[v.getUint32(at + 6, true)] ?? '');
    else if (id === 0x204) put(u16(at), u16(at + 2), text(at + 6));
    else if (id === 0x203) put(u16(at), u16(at + 2), num(u16(at + 4), v.getFloat64(at + 6, true)));
    else if (id === 0x27e) put(u16(at), u16(at + 2), num(u16(at + 4), rk(at + 6)));
    else if (id === 0xbd) for (let c = u16(at + 2), q = at + 4; q + 6 <= p - 2; c++, q += 6) put(u16(at), c, num(u16(q), rk(q + 2)));
    else if (id === 0x6) { if (u16(at + 12) === 0xffff) pending = b[at + 6] === 0 ? [u16(at), u16(at + 2)] : null; else put(u16(at), u16(at + 2), num(u16(at + 4), v.getFloat64(at + 6, true))); }
    else if (id === 0x207 && pending) { put(...pending, text(at)); pending = null; }
  }
  return sheets.map(gridOf);
}

// ---------- Texto ----------
const strip = (/** @type {string} */ html) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
/** @param {string} html @returns {Sheet[]} */
const readHtml = (html) => tagsIn(html, 'table').map((t) => tagsIn(t.body, 'tr').map((r) => [...r.body.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)(?=<\/t[dh]>|<t[dh]\b|$)/gi)].map((c) => strip(c[1]))));
/** Excel guarda a veces en codificaciones antiguas. @param {Uint8Array} b */
export function textOf(b) {
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) return new TextDecoder(b[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(b);
  const s = new TextDecoder().decode(b); return s.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(b) : s;
}
/**
 * El formato se reconoce por el contenido y no por el nombre. De un CSV salen varias lecturas, una por separador: antes de la cabecera puede haber líneas sueltas que despistan.
 * @param {Uint8Array} b @returns {Promise<Sheet[]>}
 */
export async function readSheets(b) {
  try {
    if (b[0] === 0x50 && b[1] === 0x4b) return await readXlsx(b);
    if (b[0] === 0xd0 && b[1] === 0xcf) return readXls(b);
  } catch { throw new Error(UNREADABLE); }
  const s = textOf(b); return /<table[\s>]/i.test(s) ? readHtml(s) : [',', ';', '\t', '|'].map((sep) => parseCsv(s, sep));
}
