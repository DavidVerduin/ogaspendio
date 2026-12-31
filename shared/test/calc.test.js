import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { evaluate, press, toExpr } from '../src/calc.js';
import { addDays, dayName, daysBetween, today } from '../src/dates.js';
import { euros, inkOn, signed } from '../src/format.js';
import { MAX_AMOUNT } from '../src/schema.js';

const type = (s) => [...s].reduce(press, '');
test('escribir importes', () => {
  for (const [keys, text, cents] of [['1250', '1250', 125000], ['12,5', '12,5', 1250], [',5', '0,5', 50], ['12,345', '12,34', 1234], ['1,,2', '1,2', 120], ['007', '7', 700], ['0,05', '0,05', 5], ['1234567890', '123456789', 12345678900], ['', '', 0], ['5,', '5,', 500], ['a5', '5', 500]]) { assert.equal(type(keys), text, keys); assert.equal(evaluate(text), cents, keys); }
});
test('borrar, vaciar y teclas que no hacen nada', () => {
  assert.equal(press('5,3', 'borrar'), '5,'); assert.equal(press('', 'borrar'), ''); assert.equal(press('5,3', 'vaciar'), '');
  for (const k of ['+', '−', '×', '÷', '-', '*', '/', 'Enter', '12', '']) for (const e of ['', '0', '5,3']) assert.equal(press(e, k), e, `${e} ${k}`);
});
test('un importe guardado se puede volver a editar', () => fc.assert(fc.property(fc.integer({ min: 0, max: 99999999999 }), (c) => { assert.equal(evaluate(toExpr(c)), c); assert.equal(type(toExpr(c)), toExpr(c)); })));
test('ninguna secuencia de teclas da un importe que no se pueda guardar', () => fc.assert(fc.property(fc.array(fc.constantFrom(...'0123456789,+', 'borrar', 'vaciar'), { maxLength: 30 }), (k) => { const v = evaluate(k.reduce(press, '')); assert.ok(Number.isInteger(v) && v >= 0 && v <= MAX_AMOUNT, String(v)); }), { numRuns: 3000 }));

test('euros', () => { assert.equal(euros(123456789).replace(/\s/g, ' '), '1.234.567,89 €'); assert.equal(euros(-5).replace(/\s/g, ' '), '-0,05 €'); assert.deepEqual([500, -500, 0].map((c) => signed(c).replace(/\s/g, ' ')), ['+5,00 €', '−5,00 €', '0,00 €']); });
test('tinta legible sobre cualquier color', () => { assert.equal(inkOn('#ffffff'), '#14201b'); assert.equal(inkOn('#000000'), '#ffffff'); assert.equal(inkOn('#e0a526'), '#14201b'); assert.equal(inkOn('#7a6ad8'), '#ffffff'); });
test('días', () => {
  assert.equal(today(new Date(2026, 0, 5, 23, 59)), '2026-01-05'); assert.match(today(), /^\d{4}-\d\d-\d\d$/); assert.equal(addDays('2026-02-28', 1), '2026-03-01'); assert.equal(addDays('2024-03-01', -1), '2024-02-29'); assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2, 'el cambio de hora no cuenta');
  assert.deepEqual(['2026-12-26', '2026-12-25', '2026-12-27', '2026-12-21', '2025-12-21'].map((d) => dayName(d, '2026-12-26')), ['Hoy', 'Ayer', 'Mañana', 'Lunes, 21 de diciembre', 'Domingo, 21 de diciembre de 2025']);
});
