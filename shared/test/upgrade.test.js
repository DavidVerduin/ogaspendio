import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { applyOp, OP_VERSION, validateOp } from '../src/ops.js';
import { stampOf } from '../src/hlc.js';
import { upgradeConflicts, upgradeOp, upgradeRec } from '../src/upgrade.js';

const v1 = (x) => ({ id: 'op-1', v: 1, group: 'gr-1', stamp: stampOf(5, 0, 'aaaaaa'), undoes: null, kind: 'create', entity: 'movement', entityId: 'mov-1', before: {}, after: {}, base: {}, ...x });
const M = { type: 'expense', amount: 5, date: '2026-12-26', account: 'caja-1' };
test('la categoría pasa a ser el único tag, también en lo que se cambió', () => {
  const make = upgradeOp(v1({ after: { ...M, category: 'cat-casa', note: 'x' } })); assert.equal(validateOp(make), null); assert.equal(make.v, OP_VERSION); assert.deepEqual(make.after, { ...M, tags: ['cat-casa'], note: 'x' });
  const s = stampOf(1, 0, 'aaaaaa'), edit = upgradeOp(v1({ kind: 'edit', before: { category: null, amount: 5 }, after: { category: 'cat-ocio', amount: 6 }, base: { category: s, amount: s } })); assert.equal(validateOp(edit), null); assert.deepEqual([edit.before, edit.after, edit.base], [{ tags: [], amount: 5 }, { tags: ['cat-ocio'], amount: 6 }, { tags: s, amount: s }]);
  assert.deepEqual(upgradeOp(v1({ after: { ...M, category: null } })).after.tags, []);
  const rule = upgradeOp(v1({ entity: 'rule', after: { type: 'expense', amount: 5, account: 'caja-1', start: '2026-12-26', unit: 'mes', every: 1, category: 'cat-casa' } })); assert.equal(validateOp(rule), null); assert.deepEqual(rule.after.tags, ['cat-casa']);
});
test('la propia categoría pasa a ser un tag, y su presupuesto lo sigue', () => {
  const c = upgradeOp(v1({ entity: 'category', entityId: 'cat-casa', after: { name: 'Casa', kind: 'expense', icon: 'house', color: '#4a7fd6' } })); assert.equal(c.entity, 'tag'); assert.equal(c.entityId, 'cat-casa'); assert.equal(validateOp(c), null);
  const b = upgradeOp(v1({ entity: 'budget', after: { category: 'cat-casa', amount: 5 } })); assert.deepEqual(b.after, { tag: 'cat-casa', amount: 5 }); assert.equal(validateOp(b), null);
  const a = v1({ entity: 'account', kind: 'delete', seen: { aaaaaa: stampOf(1, 0, 'aaaaaa') } }); assert.deepEqual(upgradeOp(a), { ...a, v: 2 });
});
test('los choques anotados se siguen pudiendo leer y recuperar', () => {
  const c = { field: 'category', winner: 'op', op: 'cat-ocio', current: null }, d = { field: 'amount', winner: 'op', op: 1, current: 2 }; assert.deepEqual(upgradeConflicts('movement', [c, d]), [{ field: 'tags', winner: 'op', op: ['cat-ocio'], current: [] }, d]); assert.deepEqual(upgradeConflicts('budget', [{ ...c, op: 'a', current: 'b' }]), [{ field: 'tag', winner: 'op', op: 'a', current: 'b' }]); assert.deepEqual(upgradeConflicts('tag', [d]), [d]);
});
test('propiedad: convertir y aplicar da lo mismo que aplicar y convertir, y repetirlo no cambia nada', () => {
  const D = ['aaaaaa', 'bbbbbb'], val = fc.constantFrom('cat-1', 'cat-2', null), stamp = fc.tuple(fc.nat(4), fc.constantFrom(...D)).map(([n, d]) => stampOf(n, 0, d));
  const op = fc.record({ kind: fc.constantFrom('create', 'edit', 'edit', 'delete', 'restore'), category: val, before: val, amount: fc.integer({ min: 1, max: 3 }), stamp }).map((x) => v1({ kind: x.kind, stamp: x.stamp, ...(x.kind === 'create' ? { after: { ...M, category: x.category } } : x.kind === 'edit' ? { before: { category: x.before, amount: 1 }, after: { category: x.category, amount: x.amount } } : x.kind === 'delete' ? { seen: {} } : {}) }));
  fc.assert(fc.property(fc.array(op, { minLength: 1, maxLength: 12 }), (ops) => {
    const old = ops.reduce((r, o) => applyOp(r, o), /** @type {any} */ (null)), now = ops.map(upgradeOp).reduce((r, o) => applyOp(r, o), /** @type {any} */ (null)); assert.deepEqual(upgradeRec(old), now); assert.deepEqual(upgradeRec(now), now); for (const o of ops) assert.deepEqual(upgradeOp(upgradeOp(o)), upgradeOp(o));
  }), { numRuns: 500 });
});
