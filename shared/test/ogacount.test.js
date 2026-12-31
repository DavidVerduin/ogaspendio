import test from 'node:test';
import assert from 'node:assert/strict';
import { canShare, guess, linkOf, markOf, release, settle, sharedByMe, slotOf, splitLink, titleOf, userMark } from '../src/ogacount.js';
import { SCHEMA } from '../src/schema.js';

const M = { id: 'mov-1', type: 'expense', amount: 4500, date: '2026-12-30', account: 'c1', note: 'cena' };

test('repartir deja mi parte y dejar de repartir devuelve el gasto entero', () => {
  const link = linkOf('grupo', 'oga-1'); assert.deepEqual(splitLink(link), { group: 'grupo', expense: 'oga-1' }); assert.deepEqual(splitLink(null), { group: '', expense: '' });
  const [c] = settle(M, link, { total: 4500, share: 1500 }); assert.deepEqual(c, { do: 'edit', id: 'mov-1', changes: { amount: 1500, whole: 4500, shared: link } });
  const m = { ...M, ...c.changes }; assert.deepEqual(settle(m, link, { total: 4500, share: 1500 }), [], 'sin cambios no se guarda nada'); assert.deepEqual(settle(m, link, { total: 6000, share: 2000 })[0].changes, { amount: 2000, whole: 6000, shared: link });
  assert.deepEqual(release(m), { do: 'edit', id: 'mov-1', changes: { amount: 4500, whole: null, shared: null } }); assert.equal(release(M).changes.amount, 4500); assert.deepEqual(settle(m, link, { total: 4500, share: 0 }), [{ do: 'delete', id: 'mov-1' }]);
  const f = SCHEMA.movement.fields; for (const [k, v] of Object.entries({ ...c.changes, ...release(m).changes })) assert.ok(f[k](v), k); for (const bad of ['', 'a b/c', 'x'.repeat(200), 3]) assert.equal(f.shared(bad), false); assert.equal(f.whole(0), false);
});

test('cada movimiento tiene su gasto allí: repetir un envío no crea otro, y tras borrarlo se usa uno nuevo', () => {
  const mark = markOf('ana', 'mov-1'); assert.ok(mark.startsWith(userMark('ana'))); assert.notEqual(mark, markOf('luis', 'mov-1')); assert.notEqual(mark, markOf('ana', 'mov-2'));
  assert.deepEqual(slotOf(mark, new Map()), { id: `${mark}0`, exists: false }); assert.deepEqual(slotOf(mark, new Map([[`${mark}0`, false]])), { id: `${mark}0`, exists: true }); assert.deepEqual(slotOf(mark, new Map([[`${mark}0`, true], [`${mark}1`, true]])), { id: `${mark}2`, exists: false }); assert.match(`${mark}19`, /^[\w-]{1,64}$/);
  assert.ok(sharedByMe({ ...M, shared: linkOf('g', `${mark}1`) }, 'ana')); assert.ok(!sharedByMe({ ...M, shared: linkOf('g', `${mark}1`) }, 'luis')); assert.ok(!sharedByMe({ ...M, shared: 'g/otro' }, 'ana')); assert.ok(!sharedByMe(M, 'ana'));
});

test('solo se reparten gastos sin repartir, con un título que se entienda', () => {
  assert.ok(canShare(M)); assert.ok(!canShare({ ...M, shared: 'g/e' })); assert.ok(!canShare({ ...M, type: 'income' })); assert.ok(!canShare({ ...M, type: 'transfer' }));
  assert.equal(titleOf(' cena ', ['Ocio']), 'cena'); assert.equal(titleOf('', ['Ocio', 'Casa']), 'Ocio, Casa'); assert.equal(titleOf(null, []), 'Gasto'); assert.equal(titleOf('x'.repeat(200), []).length, 80);
});

test('la parte aproximada sigue los coeficientes', () => {
  const all = [{ id: 'yo', name: 'Yo', weight: 1 }, { id: 'b', name: 'B', weight: 2 }]; assert.equal(guess(4500, all, 'yo'), 1500); assert.equal(guess(1000, [all[0], { id: 'c', name: 'C', weight: 2 }], 'yo'), 333); assert.equal(guess(4500, all, 'x'), 0); assert.equal(guess(4500, [], 'yo'), 0);
});
