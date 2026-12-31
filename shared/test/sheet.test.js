import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readSheets, textOf, UNREADABLE } from '../src/sheet.js';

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
