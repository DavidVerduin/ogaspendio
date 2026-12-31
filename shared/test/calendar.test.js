import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { monthAt, monthsAt, rowOf, sameDay, scaleOf, spentBy, stripOf, weekOf } from '../src/calendar.js';
import { addDays, daysBetween } from '../src/dates.js';

const day = fc.integer({ min: 0, max: 20_000 }).map((n) => addDays('1990-01-01', n));
test('la tira empieza en lunes, va seguida y cada día está en su semana', () => {
  const s = stripOf('2026-12-31', '2027-01-04'); assert.deepEqual(s, { start: '2026-12-28', rows: 2 }); assert.deepEqual(weekOf(s, 0), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']); assert.deepEqual(stripOf('2026-12-28', '2027-01-03'), { start: '2026-12-28', rows: 1 });
  fc.assert(fc.property(day, day, (a, b) => { const [from, to] = a < b ? [a, b] : [b, a], t = stripOf(from, to); assert.equal((daysBetween('1970-01-05', t.start) % 7 + 7) % 7, 0); assert.ok(weekOf(t, 0).includes(from)); assert.equal(rowOf(t, to), t.rows - 1); assert.ok(weekOf(t, rowOf(t, to)).includes(to)); }));
});
test('una semana es del mes que más días tiene en ella, y los meses la reparten sin huecos ni solapes', () => {
  const s = stripOf('2026-01-01', '2027-12-31'); assert.equal(monthAt(s, rowOf(s, '2026-10-01')), '2026-10-01', 'jueves 1'); assert.equal(monthAt(s, rowOf(s, '2027-01-01')), '2026-12-01', 'viernes 1');
  assert.deepEqual(monthsAt(s, rowOf(s, '2026-12-30'), rowOf(s, '2027-01-05')), [{ month: '2026-12-01', row: 48, rows: 5 }, { month: '2027-01-01', row: 53, rows: 4 }]);
  fc.assert(fc.property(day, fc.integer({ min: 0, max: 900 }), fc.integer({ min: 0, max: 30 }), (from, n, more) => {
    const t = stripOf(from, addDays(from, n + more)), first = Math.min(Math.floor(n / 7), t.rows - 1), l = monthsAt(t, first, t.rows - 1);
    assert.ok(l[0].row <= first); assert.equal(l.at(-1).row + l.at(-1).rows, t.rows); l.forEach((m, i) => { if (i) assert.equal(l[i - 1].row + l[i - 1].rows, m.row); for (let r = m.row; r < m.row + m.rows; r++) assert.ok(weekOf(t, r).filter((d) => d.slice(0, 7) === m.month.slice(0, 7)).length >= 4); });
  }));
});
test('el mismo día de otro mes, o el último si no lo tiene', () => { for (const [d, n, r] of [['2026-01-31', 1, '2026-02-28'], ['2024-01-31', 1, '2024-02-29'], ['2026-12-15', 1, '2027-01-15'], ['2026-03-31', -1, '2026-02-28'], ['2026-12-31', -12, '2025-12-31'], ['2026-05-05', 0, '2026-05-05']]) assert.equal(sameDay(d, n), r, `${d} ${n}`); });
test('lo gastado por día y por mes, sin los ingresos', () => {
  const l = [['expense', 100, '2026-12-01'], ['expense', 50, '2026-12-01'], ['income', 900, '2026-12-01'], ['expense', 7, '2026-12-02'], ['expense', 1, '2025-12-02']].map(([type, amount, date]) => ({ type, amount, date }));
  assert.deepEqual([...spentBy(l, 10)], [['2026-12-01', 150], ['2026-12-02', 7], ['2025-12-02', 1]]); assert.deepEqual([...spentBy(l, 7)], [['2026-12', 157], ['2025-12', 1]]); assert.equal(spentBy([], 7).size, 0);
});
test('tamaños: lo habitual llena, lo enorme no aplasta al resto y sin gasto no hay nada', () => {
  const f = scaleOf([...Array(9).fill(100), 1_000_000]); assert.equal(f(100), 1); assert.equal(f(1_000_000), 1); assert.equal(f(25), 0.5); assert.equal(f(0), 0); assert.equal(f(-5), 0); assert.equal(scaleOf([])(100), 0); assert.equal(scaleOf([0, 0])(100), 0); assert.equal(scaleOf([4])(1), 0.5);
  fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 1e8 }), { minLength: 1 }), fc.integer({ min: 1, max: 1e8 }), fc.integer({ min: 1, max: 1e8 }), (l, a, b) => { const g = scaleOf(l); assert.ok(g(a) > 0 && g(a) <= 1); if (a < b) assert.ok(g(a) <= g(b)); }));
});
