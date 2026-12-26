import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { addDays } from '../src/dates.js';
import { periodOf, totals, within } from '../src/stats.js';
import { average, byMonth, change, compare, niceMax, pair } from '../src/trends.js';

const m = (amount, date, category = 'a', type = 'expense') => ({ type, amount, date, category });
test('meses: suma cada uno, también los vacíos', () => { assert.deepEqual(byMonth([m(5, '2026-12-31'), m(3, '2026-12-01'), m(9, '2026-10-15'), m(100, '2026-09-30'), m(100, '2027-01-01')], '2026-12-26', 3), [{ from: '2026-10-01', amount: 9 }, { from: '2026-11-01', amount: 0 }, { from: '2026-12-01', amount: 8 }]); assert.equal(byMonth([], '2026-01-05').length, 12); assert.equal(byMonth([], '2026-01-05')[0].from, '2025-02-01'); });
test('media: solo meses terminados y desde el primer gasto', () => { const l = [0, 100, 0, 201, 999].map((amount, i) => ({ from: `2026-0${i + 1}-01`, amount })); assert.equal(average(l, '2026-05-10'), 100); assert.equal(average(l, '2026-06-01'), 325); assert.equal(average(l, '2026-02-10'), null); assert.equal(average([], '2026-02-10'), null); });
test('el mes en curso se compara hasta el mismo día', () => {
  assert.deepEqual(pair('2026-12-01', 'mes', '2026-12-26'), { cur: { from: '2026-12-01', to: '2026-12-26' }, prev: { from: '2026-11-01', to: '2026-11-26' }, partial: true }); assert.deepEqual(pair('2027-03-01', 'mes', '2027-03-30').prev, { from: '2027-02-01', to: '2027-02-28' }); assert.deepEqual(pair('2026-12-05', 'anio', '2026-12-26').prev, { from: '2025-12-01', to: '2025-12-26' });
  assert.deepEqual(pair('2026-12-05', 'mes', '2026-12-31'), { cur: periodOf('mes', '2026-12-05'), prev: periodOf('mes', '2026-11-05'), partial: false }); assert.equal(pair('2026-10-05', 'anio', '2026-12-26').partial, false); assert.deepEqual(pair('2028-02-01', 'anio', '2028-02-20').prev, { from: '2027-02-01', to: '2027-02-20' });
});
test('comparar: por tamaño del cambio, y cuadra con los totales', () => {
  const c = compare([m(100, '2026-12-01'), m(50, '2026-11-01'), m(10, '2026-12-01', 'b'), m(300, '2026-11-02', null), m(7, '2026-12-01', 'c', 'income')], 'expense', periodOf('mes', '2026-12-01'), periodOf('mes', '2026-11-01')); assert.deepEqual(c, [{ category: null, now: 0, before: 300, diff: -300 }, { category: 'a', now: 100, before: 50, diff: 50 }, { category: 'b', now: 10, before: 0, diff: 10 }]);
  assert.deepEqual(compare([m(5, '2026-12-01', 'z'), m(5, '2026-12-01', 'y'), m(5, '2026-12-01', null)], 'expense', periodOf('mes', '2026-12-01'), periodOf('mes', '2026-11-01')).map((x) => x.category), [null, 'y', 'z']);
  const move = fc.record({ type: fc.constantFrom('expense', 'income'), amount: fc.integer({ min: 1, max: 1e8 }), date: fc.integer({ min: 0, max: 60 }).map((n) => addDays('2026-11-01', n)), category: fc.constantFrom('a', 'b', null) });
  fc.assert(fc.property(fc.array(move), (l) => { const a = periodOf('mes', '2026-12-01'), b = periodOf('mes', '2026-11-01'), r = compare(l, 'expense', a, b), s = (k) => r.reduce((t, x) => t + x[k], 0); assert.equal(s('now'), totals(within(l, a)).expense); assert.equal(s('before'), totals(within(l, b)).expense); assert.equal(s('diff'), s('now') - s('before')); }), { numRuns: 500 });
});
test('eje redondo y tanto por ciento', () => { assert.deepEqual([0, 100, 101, 350, 999, 77668].map(niceMax), [100, 100, 200, 400, 1000, 100000]); assert.deepEqual([change(150, 100), change(0, 100), change(5, 0), change(2, 3)], [50, -100, null, -33]); fc.assert(fc.property(fc.integer({ min: 1, max: 1e12 }), (n) => { const x = niceMax(n); assert.ok(x >= n && x < n * 2.6); })); });
