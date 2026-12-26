import test from 'node:test';
import assert from 'node:assert/strict';
import { stampOf } from '../src/hlc.js';
import { lostAndKept, mergeItems, summarize, toChanges, undoneGroups, worthTelling } from '../src/history.js';
import { applyOp, createOp, deleteOp, editOp, restoreOp } from '../src/ops.js';

const st = (n) => stampOf(1000 + n, 0, 'aparato1'), m = (n, group) => ({ id: `op-${n}`, group, stamp: st(n) });
const item = (group, n, undoes = null, status = 'synced') => ({ group, stamp: st(n), undoes, status });

test('resume un grupo: cuándo, quién, cuántas y una muestra', () => {
  const list = Array.from({ length: 7 }, (_, i) => ({ op: createOp('movement', `mov-${i}`, { amount: i }, m(i, 'g1')), conflicts: i === 6 ? [{ field: 'amount', winner: 'op', op: 1, current: 2 }] : null })), s = summarize(list, 'g0', 'pending');
  assert.equal(s.count, 7); assert.equal(s.ops.length, 5); assert.equal(s.at, 1006); assert.equal(s.device, 'aparato1'); assert.equal(s.undoes, 'g0'); assert.equal(s.status, 'pending'); assert.deepEqual(s.conflicts, [{ field: 'amount', winner: 'op', op: 1, current: 2, opId: 'op-6', entity: 'movement', entityId: 'mov-6' }]); assert.deepEqual(summarize([{ op: list[0].op, conflicts: [{ field: 'order', winner: 'op', op: 1, current: 2 }] }], null).conflicts, []);
  assert.equal(worthTelling({ entity: 'prefs' }, { field: 'theme' }), false); assert.equal(worthTelling({ entity: 'category' }, { field: 'archived' }), false); assert.equal(worthTelling({ entity: 'category' }, { field: 'name' }), true);
});
test('une servidor y dispositivo sin repetir', () => assert.deepEqual(mergeItems([{ ...item('a', 1), seq: 9 }, item('c', 3)], [item('b', 2), item('a', 1)]).map((x) => [x.group, x.seq]), [['c', undefined], ['b', undefined], ['a', 9]]));
test('qué está deshecho, con cadenas de deshacer y rehacer', () => {
  const l = [item('a', 1), item('b', 2, 'a')]; assert.deepEqual([...undoneGroups(l)], ['a']); l.push(item('c', 3, 'b')); assert.deepEqual([...undoneGroups(l)], ['b']); l.push(item('d', 4, 'c')); assert.deepEqual([...undoneGroups(l)].sort(), ['a', 'c']); assert.deepEqual([...undoneGroups([item('a', 1), item('b', 2, 'a', 'rejected')])], []);
});
test('lo perdido y lo que quedó', () => { assert.deepEqual(lostAndKept({ field: 'x', winner: 'op', op: 1, current: 2 }), { lost: 2, kept: 1 }); assert.deepEqual(lostAndKept({ field: 'x', winner: 'current', op: 1, current: 2 }), { lost: 1, kept: 2 }); });
test('operaciones como cambios, para reintentar', () => {
  const c = createOp('movement', 'mov-1', { amount: 1 }, m(1, 'g')), r = applyOp(null, c), e = editOp(r, { amount: 2 }, m(2, 'g')); assert.deepEqual(toChanges([c, e, deleteOp(r, m(3, 'g')), restoreOp(r, m(4, 'g'))]), [{ do: 'create', entity: 'movement', id: 'mov-1', fields: { amount: 1 } }, { do: 'edit', id: 'mov-1', changes: { amount: 2 } }, { do: 'delete', id: 'mov-1' }, { do: 'restore', id: 'mov-1' }]);
});
