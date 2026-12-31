import test from 'node:test';
import assert from 'node:assert/strict';
import { canShare, guess, importedId, linkOf, markOf, planSync, release, settle, sharedByMe, slotOf, splitLink, titleOf, userMark } from '../src/ogacount.js';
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

const G = 'grupo-1', remote = (/** @type {string} */ id, /** @type {any} */ x = {}) => ({ id, kind: 'expense', title: `Gasto ${id}`, date: '2026-12-20', total: 3000, share: 1000, deleted: false, ...x });
const sync = (/** @type {any[]} */ expenses, /** @type {any[]} */ movements = [], /** @type {any} */ o = {}) => planSync([{ group: G, expenses }], { user: 'ana', movements, known: (id) => movements.some((m) => m.id === id) || (o.deleted ?? []).includes(id), account: 'cuenta-1', since: '2026-12-01', at: 100, ...o });
/** Aplica un plan como lo haría el motor. */
const apply = (/** @type {any[]} */ movements, /** @type {any[]} */ changes) => { const by = new Map(movements.map((m) => [m.id, m])); for (const c of changes) if (c.do === 'delete') by.delete(c.id); else by.set(c.id, { ...by.get(c.id), id: c.id, ...(c.fields ?? c.changes) }); return [...by.values()]; };

test('sincronizar trae mi parte sin tags, y repetirlo no cambia nada', () => {
  const all = [remote('a'), remote('b', { kind: 'income', share: 500, title: 'devolución' }), remote('c', { share: 0 }), remote('d', { deleted: true }), remote('e', { date: '2026-11-30' }), remote('f', { date: 'mal' })], p = sync(all);
  assert.deepEqual([p.added, p.updated, p.removed, p.hidden], [2, 0, 0, 0]); assert.deepEqual(p.changes[0], { do: 'set', entity: 'movement', id: importedId(`${G}/a`), fields: { type: 'expense', amount: 1000, whole: 3000, shared: `${G}/a`, date: '2026-12-20', at: 100, note: 'Gasto a', tags: [], account: 'cuenta-1', toAccount: null } }); assert.equal(p.changes[1].fields.type, 'income'); for (const c of p.changes) for (const [k, v] of Object.entries(c.fields)) assert.ok(SCHEMA.movement.fields[k](v), k);
  const here = apply([], p.changes); assert.deepEqual(sync(all, here).changes, []); const edited = here.map((m) => ({ ...m, note: 'mi nota', tags: ['t'], date: '2026-12-21' })); assert.deepEqual(sync(all, edited).changes, [], 'la nota, los tags y la fecha son de aquí');
});

test('sincronizar sigue lo que cambia allí: importe, borrado y dejar de participar', () => {
  const here = apply([], sync([remote('a'), remote('b'), remote('c')]).changes), p = sync([remote('a', { total: 6000, share: 2000 }), remote('b', { deleted: true, share: 0 }), remote('c', { share: 0 })], here); assert.deepEqual([p.added, p.updated, p.removed], [0, 1, 2]);
  const now = apply(here, p.changes); assert.deepEqual(now.map((m) => [m.amount, m.whole]), [[2000, 6000]]); assert.deepEqual(sync([remote('a', { total: 6000, share: 2000, date: '2020-01-01' })], now).changes, [], 'lo ya enlazado se sigue aunque quede fuera de la fecha');
});

test('lo que se repartió desde aquí no llega dos veces, y si se perdió el enlace se recupera', () => {
  const id = `${markOf('ana', 'mov-1')}0`, all = [remote(id, { total: 4500, share: 1500 })], link = linkOf(G, id), linked = { ...M, amount: 1500, whole: 4500, shared: link };
  assert.deepEqual(sync(all, [linked]).changes, []); assert.deepEqual(sync(all, [M]).changes, [{ do: 'edit', id: 'mov-1', changes: { amount: 1500, whole: 4500, shared: link } }]); assert.deepEqual(sync(all, []).changes, [], 'se borró aquí: no vuelve como si fuera de otro'); assert.equal(sync(all, [], { user: 'luis' }).added, 1, 'para otra persona del grupo es un gasto más');
  assert.deepEqual(sync([remote(id, { deleted: true, share: 0 })], [linked]).changes, [release(linked)], 'borrado allí: vuelve a ser entero mío'); assert.deepEqual(sync([remote(id, { deleted: true, share: 0 })], [M]).changes, []);
  const next = `${markOf('ana', 'mov-1')}1`, both = [remote(id, { deleted: true, share: 0 }), remote(next)]; assert.equal(sync(both, [M]).changes[0].changes.shared, linkOf(G, next)); assert.deepEqual(sync(both, [{ ...linked, amount: 1000, whole: 3000, shared: linkOf(G, next) }]).changes, []);
  const twice = planSync([{ group: G, expenses: [remote(id)] }, { group: 'grupo-2', expenses: [remote(id)] }], { user: 'ana', movements: [M], known: () => true, account: 'c1', since: '2026-01-01', at: 1 }); assert.equal(twice.changes.length, 1, 'un movimiento solo puede estar en un sitio');
});

test('lo que se borró aquí no vuelve, salvo que se pida', () => {
  const deleted = [importedId(`${G}/a`)]; assert.deepEqual(sync([remote('a'), remote('b')], [], { deleted }), { ...sync([remote('b')]), hidden: 1 }); const again = sync([remote('a')], [], { deleted, again: true }); assert.deepEqual([again.added, again.hidden, again.changes[0].id], [1, 0, deleted[0]]);
  const loose = { ...M, id: deleted[0] }; assert.deepEqual(sync([remote('a')], [loose], { again: true }).changes, []);
});
