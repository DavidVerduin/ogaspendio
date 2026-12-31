import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { addDays } from '../src/dates.js';
import { balance, balances, byDay, byTag, effect, effectOn, newest, percents, periodName, periodOf, PERIODS, sharesOf, shiftPeriod, slices, tagsOf, totals, within } from '../src/stats.js';

const day = fc.integer({ min: 0, max: 60_000 }).map((n) => addDays('1975-01-01', n)), kind = fc.constantFrom(...PERIODS);
const move = fc.record({ id: fc.uuid(), type: fc.constantFrom('expense', 'income', 'transfer'), amount: fc.integer({ min: 1, max: 1e9 }), date: fc.integer({ min: 0, max: 800 }).map((n) => addDays('2025-01-01', n)), tags: fc.constantFrom([], ['a'], ['b'], ['c'], null), at: fc.integer({ min: 0, max: 5 }) });

test('periodos con fechas conocidas', () => {
  assert.deepEqual(periodOf('dia', '2026-12-26'), { from: '2026-12-26', to: '2026-12-26' }); assert.deepEqual(periodOf('semana', '2026-12-26'), { from: '2026-12-21', to: '2026-12-27' }); assert.deepEqual(periodOf('semana', '2026-12-21').from, '2026-12-21'); assert.deepEqual(periodOf('semana', '2027-01-01'), { from: '2026-12-28', to: '2027-01-03' });
  assert.deepEqual(periodOf('mes', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' }); assert.deepEqual(periodOf('mes', '2026-12-31'), { from: '2026-12-01', to: '2026-12-31' }); assert.deepEqual(periodOf('anio', '2026-05-05'), { from: '2026-01-01', to: '2026-12-31' });
  assert.equal(shiftPeriod('mes', '2026-01-31', -1), '2025-12-01'); assert.equal(shiftPeriod('mes', '2026-12-26', 1), '2027-01-01'); assert.equal(shiftPeriod('mes', '2026-12-26', 14), '2028-02-01'); assert.equal(shiftPeriod('anio', '2026-12-26', -2), '2024-01-01'); assert.equal(shiftPeriod('semana', '2026-12-26', 1), '2026-12-28'); assert.equal(shiftPeriod('dia', '2026-02-28', 1), '2026-03-01');
});
test('nombres de los periodos', () => {
  const n = (k, d) => periodName(k, d, '2026-12-26'); assert.equal(n('mes', '2026-12-02'), 'Diciembre'); assert.equal(n('mes', '2025-01-02'), 'Enero de 2025'); assert.equal(n('anio', '2024-01-02'), '2024'); assert.equal(n('dia', '2026-12-26'), 'Hoy'); assert.equal(n('dia', '2026-12-25'), 'Ayer'); assert.match(n('dia', '2026-12-21'), /^Lun, 21 dic$/); assert.equal(n('semana', '2026-12-26'), '21 – 27 dic'); assert.equal(n('semana', '2026-12-01'), '30 nov – 6 dic'); assert.match(n('semana', '2025-12-10'), /^8 – 14 dic 2025$/);
});
test('los periodos cubren todos los días sin huecos ni repeticiones', () => fc.assert(fc.property(kind, day, fc.integer({ min: -30, max: 30 }), (k, d, n) => {
  const p = periodOf(k, d); assert.ok(p.from <= d && d <= p.to); assert.deepEqual(periodOf(k, p.from), p); assert.deepEqual(periodOf(k, p.to), p); assert.equal(shiftPeriod(k, d, 1), addDays(p.to, 1)); assert.equal(shiftPeriod(k, shiftPeriod(k, d, n), -n), p.from);
}), { numRuns: 2000 }));
test('los totales cuadran al céntimo con la lista, se sumen como se sumen', () => fc.assert(fc.property(fc.array(move, { maxLength: 60 }), kind, (list, k) => {
  const t = totals(list), sum = (l) => l.reduce((a, x) => a + x.amount, 0); assert.equal(t.net, list.reduce((a, m) => a + effect(m), 0)); assert.equal(sum(byTag(list, 'expense')), t.expense); assert.equal(sum(byTag(list, 'income')), t.income); assert.equal(byDay(list).reduce((a, d) => a + d.net, 0), t.net); assert.equal(byDay(list).flatMap((d) => d.items).length, list.length);
  let all = 0; for (let d = '2025-01-01'; d <= '2027-12-31'; d = shiftPeriod(k === 'dia' ? 'mes' : k, d, 1)) all += totals(within(list, periodOf(k === 'dia' ? 'mes' : k, d))).net; if (k !== 'semana') assert.equal(all, t.net); assert.equal(balance(list, [{ initial: 500 }, {}], '9999-12-31'), 500 + t.net);
}), { numRuns: 500 }));
test('saldo hasta un día, sin contar lo futuro ni las transferencias', () => { const m = (type, amount, date) => ({ type, amount, date }); assert.equal(balance([m('income', 1000, '2026-12-01'), m('expense', 300, '2026-12-26'), m('expense', 50, '2026-12-27'), m('transfer', 999, '2026-12-02')], [{ initial: -100 }], '2026-12-26'), 600); });
test('orden y días', () => {
  const l = [{ id: 'a', date: '2026-01-01', at: 1 }, { id: 'b', date: '2026-01-02' }, { id: 'c', date: '2026-01-01', at: 9 }, { id: 'd', date: '2026-01-02' }].map((x) => ({ type: 'expense', amount: 100, ...x })); assert.deepEqual(newest(l).map((x) => x.id), ['d', 'b', 'c', 'a']); assert.deepEqual(byDay(l).map((d) => [d.date, d.net, d.items.length]), [['2026-01-02', -200, 2], ['2026-01-01', -200, 2]]);
  assert.deepEqual(byTag([{ type: 'expense', amount: 5, date: '', tags: ['b'] }, { type: 'expense', amount: 5, date: '', tags: ['a'] }, { type: 'expense', amount: 5, date: '' }], 'expense').map((x) => x.tag), [null, 'a', 'b']);
});
test('los porcentajes suman 100', () => { assert.deepEqual(percents([1, 1, 1]), [34, 33, 33]); assert.deepEqual(percents([]), []); assert.deepEqual(percents([0, 0]), [0, 0]); fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 1e9 }), { minLength: 1, maxLength: 20 }), (l) => assert.equal(percents(l).reduce((a, b) => a + b), 100))); });
test('dónut: cierra el círculo y junta lo pequeño', () => {
  const l = [50, 20, 10, 5, 5, 4, 3, 2, 1].map((amount, id) => ({ id, amount })), s = slices(l); assert.equal(s.length, 7); assert.equal(s[6].item, null); assert.equal(s[6].amount, 6); assert.equal(s[1].start, 0.5); assert.ok(Math.abs(s[6].start + s[6].size - 1) < 1e-9); assert.equal(slices(l.slice(0, 7)).length, 7); assert.ok(slices(l.slice(0, 7)).every((x) => x.item)); assert.deepEqual(slices([]), []);
});
test('saldos por cuenta: una transferencia no crea ni destruye dinero', () => {
  const A = [{ id: 'a', initial: 100 }, { id: 'b', initial: -50 }, { id: 'c' }], m = fc.record({ type: fc.constantFrom('expense', 'income', 'transfer'), amount: fc.integer({ min: 1, max: 1e6 }), date: fc.constantFrom('2026-01-01', '2026-02-01', '2026-03-01'), account: fc.constantFrom('a', 'b', 'c'), toAccount: fc.constantFrom('a', 'b', 'c') });
  fc.assert(fc.property(fc.array(m), (l) => { const b = balances(l, A, '2026-02-01'); assert.equal([...b.values()].reduce((x, y) => x + y, 0), balance(l, A, '2026-02-01')); for (const x of A) assert.equal(b.get(x.id), (x.initial ?? 0) + l.filter((k) => k.date <= '2026-02-01').reduce((s, k) => s + effectOn(k, x.id), 0)); }), { numRuns: 500 });
  const t = { type: 'transfer', amount: 30, date: '2026-01-01', account: 'a', toAccount: 'b' }; assert.deepEqual([...balances([t, { ...t, type: 'expense', account: 'zz' }], A, '2026-12-31')], [['a', 70], ['b', -20], ['c', 0]]); assert.equal(effectOn({ ...t, type: 'income' }, 'a'), 30);
});
test('con varios tags, un movimiento cuenta entero en cada uno y una sola vez en el total', () => {
  const l = [{ type: 'expense', amount: 600, date: '', tags: ['casa', 'viaje'] }, { type: 'expense', amount: 400, date: '', tags: ['casa'] }, { type: 'income', amount: 9, date: '', tags: ['casa'] }]; assert.deepEqual(byTag(l, 'expense'), [{ tag: 'casa', amount: 1000, count: 2 }, { tag: 'viaje', amount: 600, count: 1 }]); assert.equal(totals(l).expense, 1000);
  assert.deepEqual(sharesOf([1000, 600], 1000), [100, 60]); assert.deepEqual(sharesOf([1, 1, 1], 3), [34, 33, 33], 'sin solaparse suman 100'); assert.deepEqual(sharesOf([], 0), []); assert.deepEqual([tagsOf({}), tagsOf({ tags: null }), tagsOf({ tags: ['a'] })], [[], [], ['a']]);
});
