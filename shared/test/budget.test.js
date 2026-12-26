import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetId, progress, stateOf } from '../src/budget.js';

test('avisa al 80 % y se pasa solo por encima del límite', () => { assert.deepEqual([0, 7999, 8000, 10000, 10001].map((s) => stateOf(s, 10000)), ['ok', 'ok', 'near', 'near', 'over']); assert.equal(budgetId('cat-ocio'), 'pre-cat-ocio'); });
test('cuenta solo los gastos de esa categoría y ese mes', () => {
  const m = (category, amount, date, type = 'expense') => ({ type, amount, date, category }), l = [m('a', 500, '2026-12-01'), m('a', 400, '2026-12-31'), m('a', 9999, '2026-11-30'), m('a', 9999, '2027-01-01'), m('a', 9999, '2026-12-05', 'income'), m(null, 9999, '2026-12-05'), m('b', 300, '2026-12-05')];
  const p = progress(l, [{ category: 'c', amount: 100 }, { category: 'b', amount: 200 }, { category: 'a', amount: 1000 }, { category: 'd', amount: 50 }], '2026-12-26'); assert.deepEqual(p.map((x) => [x.category, x.spent, x.left, x.state]), [['b', 300, -100, 'over'], ['a', 900, 100, 'near'], ['c', 0, 100, 'ok'], ['d', 0, 50, 'ok']]); assert.equal(p[1].share, 0.9); assert.deepEqual(progress(l, [], '2026-12-26'), []);
});
