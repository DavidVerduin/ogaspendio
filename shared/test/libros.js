// Construye ficheros .xlsx y .xls mínimos, byte a byte, para probar casos que otras bibliotecas no escriben.
import zlib from 'node:zlib';

const bytes = (/** @type {number[]} */ ...l) => Buffer.from(l), u16 = (/** @type {number} */ n) => bytes(n & 255, (n >> 8) & 255), u32 = (/** @type {number} */ n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; }, f64 = (/** @type {number} */ n) => { const b = Buffer.alloc(8); b.writeDoubleLE(n); return b; };

/**
 * ZIP. Los campos opcionales son los que rellenan otros programas y hay que saber saltarse.
 * @param {{ name: string, text?: string, raw?: Buffer, store?: boolean, declared?: number, extra?: number, localExtra?: number, comment?: number }[]} files @param {number} [tail] bytes de comentario al final
 */
export function zip(files, tail = 0) {
  const local = [], central = []; let at = 0;
  for (const f of files) {
    const plain = Buffer.from(f.text ?? ''), data = f.raw ?? (f.store ? plain : zlib.deflateRawSync(plain)), name = Buffer.from(f.name), method = u16(f.store ? 0 : 8), sizes = Buffer.concat([u32(0), u32(data.length), u32(f.declared ?? plain.length)]);
    const head = Buffer.concat([u32(0x04034b50), u16(20), u16(0), method, u32(0), sizes, u16(name.length), u16(f.localExtra ?? 0), name, Buffer.alloc(f.localExtra ?? 0, 1)]);
    central.push(u32(0x02014b50), u16(20), u16(20), u16(0), method, u32(0), sizes, u16(name.length), u16(f.extra ?? 0), u16(f.comment ?? 0), u16(0), u16(0), u32(0), u32(at), name, Buffer.alloc((f.extra ?? 0) + (f.comment ?? 0), 1));
    local.push(head, data); at += head.length + data.length;
  }
  const dir = Buffer.concat(central); return new Uint8Array(Buffer.concat([...local, dir, u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(dir.length), u32(at), u16(tail), Buffer.alloc(tail, 65)]));
}
/** Hoja de .xlsx con las filas dadas en XML. @param {string} rows */
export const sheetXml = (rows) => `<?xml version="1.0"?><worksheet><sheetData>${rows}</sheetData></worksheet>`;

/** Registro de un .xls. @param {number} id @param {...(Buffer | number)} parts los números ocupan dos bytes */
export const rec = (id, ...parts) => { const body = Buffer.concat(parts.map((p) => (typeof p === 'number' ? u16(p) : p))); return Buffer.concat([u16(id), u16(body.length), body]); };
/** Texto de un .xls: largo, si va con dos bytes por letra, y letras. @param {string} s */
export const str = (s, wide = /[^\0-\xff]/.test(s)) => Buffer.concat([u16(s.length), bytes(wide ? 1 : 0), Buffer.from(s, wide ? 'utf16le' : 'latin1')]);
export const book = (/** @type {Buffer[]} */ ...l) => Buffer.concat([rec(0x809, 0x600, 5, 0, 0), ...l]), page = (/** @type {Buffer[]} */ ...l) => Buffer.concat([rec(0x809, 0x600, 0x10, 0, 0), ...l, rec(0x0a)]);
/** Mete el libro en su contenedor. @param {Buffer} data */
export function xls(data, name = 'Workbook') {
  const SIZE = 512, n = Math.ceil(data.length / SIZE), END = 0xfffffffe, head = Buffer.alloc(SIZE), fat = Buffer.alloc(SIZE, 0xff), dir = Buffer.alloc(SIZE), body = Buffer.alloc(n * SIZE); if (n > 120) throw new Error('demasiado para una prueba');
  head.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); head.writeUInt16LE(9, 30); head.writeUInt16LE(6, 32); head.writeUInt32LE(1, 44); head.writeUInt32LE(1, 48); head.writeUInt32LE(END, 60); head.writeUInt32LE(END, 68); head.fill(0xff, 76); head.writeUInt32LE(0, 76);
  fat.writeUInt32LE(0xfffffffd, 0); fat.writeUInt32LE(END, 4); for (let i = 0; i < n; i++) fat.writeUInt32LE(i === n - 1 ? END : i + 3, (i + 2) * 4);
  const entry = (/** @type {number} */ at, /** @type {string} */ s, /** @type {number} */ start, /** @type {number} */ size) => { dir.write(s, at, 'utf16le'); dir.writeUInt16LE(s.length * 2 + 2, at + 64); dir.writeUInt32LE(start, at + 116); dir.writeUInt32LE(size, at + 120); };
  entry(0, 'Root Entry', END, 0); entry(128, name, 2, data.length); data.copy(body); return new Uint8Array(Buffer.concat([head, fat, dir, body]));
}
export { bytes, f64, u16, u32 };
