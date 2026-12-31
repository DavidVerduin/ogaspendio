import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readSheets, textOf, UNREADABLE } from '../src/sheet.js';
import { book, bytes as raw, f64, page, rec, sheetXml, str, u16, u32, xls, zip } from './libros.js';

const file = (/** @type {string} */ n) => new Uint8Array(fs.readFileSync(new URL(`./ficheros/${n}`, import.meta.url)));
const bytes = (/** @type {string} */ s) => new TextEncoder().encode(s);

test('fórmulas, fechas con hora, formatos propios y años contados desde 1904', async () => {
  for (const n of ['raro.xls', 'raro.xlsx', 'raro-1904.xls', 'raro-1904.xlsx']) {
    const [rows] = await readSheets(file(n)); assert.deepEqual(rows.map((r) => r.slice(0, 3)).map((r, i) => (i === 3 ? [r[0], r[2]] : r)), [['Fecha', 'Concepto', 'Importe'], ['2026-12-01', 'Fórmula <b>', '-12.50'], ['2026-12-02', 'Normal & más', '-1234567.89'], ['2026-12-03', '-3']], n);
    assert.equal(rows[1][3], '2026-12-01 12:00:00', n);
  }
});

test('un .xls tan grande que la lista de sus sectores no cabe en la cabecera', async () => {
  const b = file('banco.xls'), v = new DataView(b.buffer), size = 512, big = new Uint8Array(b.length + size), w = new DataView(big.buffer), extra = b.length / size - 1; big.set(b); assert.equal(b.length % size, 0);
  for (let i = 0; i < 127; i++) { w.setUint32(b.length + i * 4, i < 109 ? v.getUint32(76 + i * 4, true) : 0xffffffff, true); if (i < 109) w.setUint32(76 + i * 4, 0xffffffff, true); }
  w.setUint32(b.length + 508, 0xfffffffe, true); w.setUint32(68, extra, true); w.setUint32(72, 1, true); assert.deepEqual(await readSheets(big), await readSheets(b));
});

test('un .xls con contraseña o de Excel 95 no se lee', async () => {
  const find = (/** @type {Uint8Array} */ b, /** @type {number[]} */ l) => { for (let i = 512; i < b.length; i++) if (l.every((x, k) => b[i + k] === x)) return i; throw new Error('no está'); };
  const old = file('banco.xls'); old[find(old, [0x09, 0x08, 0x10, 0x00, 0x00, 0x06]) + 5] = 5; await assert.rejects(readSheets(old), { message: UNREADABLE });
  const locked = file('banco.xls'), at = find(locked, [0x09, 0x08, 0x10, 0x00, 0x00, 0x06]) + 20; locked[at] = 0x2f; locked[at + 1] = 0; await assert.rejects(readSheets(locked), { message: UNREADABLE });
});

test('el texto se entiende en las codificaciones que usa Excel', () => {
  assert.equal(textOf(bytes('ñ €')), 'ñ €'); assert.equal(textOf(Uint8Array.from([0xf1, 0x20, 0x80])), 'ñ €'); assert.equal(textOf(Uint8Array.from([0xff, 0xfe, 0xf1, 0])), 'ñ'); assert.equal(textOf(Uint8Array.from([0xfe, 0xff, 0, 0xf1])), 'ñ');
});

test('las entidades de un HTML', async () => assert.deepEqual(await readSheets(bytes('<TABLE><tr><th>a&amp;b<td>&#65;&#x42;&nbsp;&nada;<br>c</tr></TABLE>')), [[['a&b', 'AB &nada; c']]]));

// ---------- Ficheros construidos a mano ----------
const xlsx = (/** @type {string} */ rows, /** @type {Record<string, string>} */ more = {}) => zip([{ name: 'xl/worksheets/sheet1.xml', text: sheetXml(rows) }, ...Object.entries(more).map(([n, text]) => ({ name: `xl/${n}.xml`, text }))]);
const one = async (/** @type {Uint8Array} */ b) => (await readSheets(b))[0];
/** Formatos de fecha que Excel trae de serie, y los números que los rodean, que son de hora o de número. */
const DATES = [14, 15, 16, 17, 22, 27, 30, 36, 50, 55, 58], OTHERS = [0, 2, 13, 18, 21, 23, 26, 37, 45, 49, 59];

test('.xlsx: celdas de todos los tipos, saltadas, sin referencia o vacías', async () => {
  const rows = '<row r="1"><c r="A1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>en la celda</t></is></c><c r="AB1"><v>7</v></c></row><row><c><v>1</v></c><c t="str"><v>a&amp;b</v></c><c t="b"><v>1</v></c><c t="n"><v>2.5</v></c><c t="s"><v>9</v></c></row><row><c r="B3" s="1"/><c r="C3" s="1"><v></v></c><c r="D3" s="1"><v>46357</v></c></row>';
  const got = await one(xlsx(rows, { sharedStrings: '<sst><si><t>cero</t></si><si><t>uno</t></si></sst>', styles: '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>' }));
  assert.deepEqual(got, [['uno', '', 'en la celda', ...Array(24).fill(''), '7'], ['1', 'a&b', '1', '2.50', ''], ['', '', '', '2026-12-01']]);
});

test('.xlsx: textos con formato, con guía de pronunciación y con prefijos en las etiquetas', async () => {
  const sst = '<x:sst><x:si><x:r><x:t>Caf</x:t></x:r><x:r><x:t xml:space="preserve">é &#39;Sol&apos;</x:t></x:r></x:si><x:si><x:t>東京</x:t><x:rPh sb="0"\n eb="2"><x:t>とうきょう</x:t></x:rPh><x:rPh sb="1" eb="2"><x:t>x</x:t></x:rPh></x:si><si><t>大阪</t><rPh sb="0" eb="1"><t>おお</t></rPh></si></x:sst>';
  assert.deepEqual(await one(xlsx('<x:row><x:c t="s"><x:v>0</x:v></x:c><x:c t="s"><x:v>1</x:v></x:c><x:c t="s"><x:v>2</x:v></x:c></x:row>', { sharedStrings: sst })), [["Café 'Sol'", '東京', '大阪']]);
});

test('qué formatos son de fecha, de serie y propios', async () => {
  const own = /** @type {[string, boolean][]} */ ([['dd/mm/yyyy', true], ['yy', true], ['[$-C0A]d mmm', true], ['0.00 "día y"', false], ['[Red]0.00', false], ['\\d0', false], ['hh:mm', false], ['#,##0.00', false]]), all = [...DATES.map((id) => ({ id, date: true })), ...OTHERS.map((id) => ({ id, date: false })), ...own.map(([, date], i) => ({ id: 164 + i, date }))];
  const esc = (/** @type {string} */ s) => s.replaceAll('"', '&quot;'), want = all.map((x) => [String(x.id), x.date ? '2026-12-01' : '46357']);
  assert.deepEqual(await one(xlsx(all.map((x, i) => `<row><c t="str"><v>${x.id}</v></c><c s="${i}"><v>46357</v></c></row>`).join(''), { styles: `<styleSheet><numFmts>${own.map(([f], i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts><cellXfs>${all.map((x) => `<xf numFmtId="${x.id}"/>`).join('')}</cellXfs></styleSheet>` })), want, 'xlsx');
  assert.deepEqual(await one(xls(book(...own.map(([f], i) => rec(0x41e, 164 + i, str(f))), ...all.map((x) => rec(0xe0, 0, x.id)), page(...all.flatMap((x, i) => [rec(0x204, i, 0, 0, str(String(x.id))), rec(0x203, i, 1, i, f64(46357))]))))), want, 'xls');
});

test('.xlsx: las hojas salen en su orden, y se salta lo que no es una hoja', async () => {
  const cell = (/** @type {string} */ v) => sheetXml(`<row><c t="str"><v>${v}</v></c></row>`), junk = Buffer.from([255, 254, 253]);
  const b = zip([{ name: 'xl/worksheets/sheet10.xml', text: cell('diez'), localExtra: 300 }, { name: 'xl/media/foto.xml.png', raw: junk, extra: 9, comment: 300 }, { name: 'xl/worksheets/sheet2.xml', text: cell('dos'), store: true, extra: 300, comment: 4 }, { name: 'otra/xl/worksheets/sheet3.xml', text: cell('otra') }, { name: 'xl/worksheets/_rels/sheet1.xml.rels', text: cell('rel') }, { name: '/xl/worksheets/sheet1.xml', text: cell('uno') }, { name: 'xl/workbook.xml', text: '<workbook><workbookPr date1904 = "true"/></workbook>' }], 7);
  assert.deepEqual(await readSheets(b), [[['uno']], [['dos']], [['diez']]]);
});

test('.xlsx: uno que al descomprimirse ocuparía demasiado no se abre', async () => {
  const sheet = { name: 'xl/worksheets/sheet1.xml', text: sheetXml('<row><c><v>1</v></c></row>') }; assert.deepEqual(await readSheets(zip([{ ...sheet, declared: 60_000_000 }])), [[['1']]]);
  await assert.rejects(readSheets(zip([{ ...sheet, declared: 40_000_000 }, { name: 'xl/styles.xml', text: '', declared: 20_000_001 }])), { message: UNREADABLE }); assert.match(UNREADABLE, /guárdalo como \.xlsx o \.csv/);
});

test('.xls: números de todas las formas, fórmulas y celdas desordenadas', async () => {
  const rk = (/** @type {number} */ n) => u32(n), int = (/** @type {number} */ n, cents = 0) => rk((n << 2) | 2 | cents), dbl = (/** @type {number} */ n, cents = 0) => rk((f64(n).readUInt32LE(4) & ~3) | cents), formula = (/** @type {number} */ r, /** @type {number} */ c, /** @type {Buffer} */ value, style = 0) => rec(0x6, r, c, style, value, 0, u32(0));
  const special = (/** @type {number} */ kind) => raw(kind, 0, 1, 0, 0, 0, 0xff, 0xff);
  const b = xls(book(rec(0xe0, 0, 0), rec(0xe0, 0, 14), rec(0x203, 9, 9, 0, f64(1)), page(
    rec(0x203, 3, 0, 0, f64(-12.5)), rec(0x27e, 3, 1, 0, int(-7)), rec(0x27e, 3, 2, 0, int(-1234, 1)), rec(0x27e, 3, 3, 0, dbl(0.5)), rec(0x27e, 3, 4, 0, dbl(-2550, 1)), rec(0x27e, 3, 5, 1, int(46357)),
    rec(0xbd, 1, 1, 0, int(1), 1, int(46357), 0, int(250, 1), 3), rec(0x204, 1, 0, 0, str('uno')), rec(0x204, 1, 5, 0, str('€uro')),
    formula(2, 0, f64(99.5)), formula(2, 1, f64(46357), 1), formula(2, 2, special(0)), rec(0x4bc, 0), rec(0x207, str('resultado')), formula(2, 3, special(0)), rec(0x207, str('más €')), formula(2, 4, special(1)), rec(0x207, str('no es de nadie')), formula(2, 5, special(3)), rec(0x207, str('tampoco')), rec(0x204, 2, 6, 0, str('fin')),
  )));
  assert.deepEqual(await readSheets(b), [[['uno', '1', '2026-12-01', '2.50', '', '€uro'], ['99.50', '2026-12-01', 'resultado', 'más €', '', '', 'fin'], ['-12.50', '-7', '-12.34', '0.50', '-25.50', '2026-12-01']]]);
});

test('.xls: textos con formato o añadidos, y uno partido entre dos registros', async () => {
  const wide = (/** @type {string} */ s) => Buffer.from(s, 'utf16le'), latin = (/** @type {string} */ s) => Buffer.from(s, 'latin1');
  const first = [u32(6), u32(6), str('normal'), u16(3), raw(8), u16(2), latin('ric'), Buffer.alloc(8, 7), u16(2), raw(5), u32(5), wide('é€'), Buffer.alloc(5, 7), u16(2), raw(12), u16(1), u32(3), latin('xy'), Buffer.alloc(7, 7), u16(8), raw(0), latin('par')];
  const texts = book(rec(0xfc, ...first), rec(0x3c, raw(1), wide('t€')), rec(0x3c, raw(0), latin('ido'), str('último')), page(...[0, 1, 2, 3, 4, 5, 6].map((i) => rec(0xfd, 0, i, 0, u32(i)))));
  assert.deepEqual(await one(xls(texts)), [['normal', 'ric', 'é€', 'xy', 'part€ido', 'último', '']]);
});

test('.xls: fechas desde 1904, varias hojas y un gráfico, que no es una hoja', async () => {
  const day = (/** @type {number} */ n) => rec(0x203, 0, 0, 0, f64(n)), b = (/** @type {Buffer[]} */ ...l) => xls(book(...l, rec(0xe0, 0, 14), page(day(100)), rec(0x809, 0x600, 0x20, 0, 0), rec(0x0a), page(day(101))));
  assert.deepEqual(await readSheets(b()), [[['1900-04-09']], [['1900-04-10']]]); assert.deepEqual(await readSheets(b(rec(0x22, 1))), [[['1904-04-10']], [['1904-04-11']]]); assert.deepEqual(await readSheets(b(rec(0x22, 0))), await readSheets(b()));
  await assert.rejects(readSheets(xls(book(page(day(1))), 'Otra cosa')), { message: UNREADABLE });
});

test('un CSV cuyas primeras letras se parecen a otro formato se lee como texto', async () => {
  const csv = async (/** @type {string} */ s) => (await readSheets(Uint8Array.from(s, (c) => c.charCodeAt(0))))[1][0]; for (const s of ['Producto', 'OK', '\xd0a', 'a\xcf', '\xffa', 'a\xfe', '\xfea', 'a\xff']) assert.deepEqual(await csv(`${s};b`), [s, 'b'], s);
  assert.deepEqual((await readSheets(bytes('a|b\n1|2')))[3], [['a', 'b'], ['1', '2']]); assert.deepEqual((await readSheets(bytes('a\tb')))[2], [['a', 'b']]);
});

test('una tabla HTML con espacios y saltos dentro de las celdas', async () => assert.deepEqual(await readSheets(bytes('<table\n border=1><tr><td> Pago \n\t en <b>TIENDA</b> </td><td></td><td>3</td></tr></table>')), [[['Pago en TIENDA', '', '3']]]));
