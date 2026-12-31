import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import fc from 'fast-check';
import { openEngine, randomId } from '../client/engine.js';
import { applyOp } from '../src/ops.js';
import { stampOf } from '../src/hlc.js';
import { upgradeOp } from '../src/upgrade.js';

const M = { type: 'expense', amount: 1200, date: '2026-12-26', account: 'caja' };
const open = (idb = new IDBFactory(), o = {}) => openEngine({ name: 'x', idb, ...o });
const add = async (e, f = {}) => (await e.run([{ do: 'create', entity: 'movement', fields: { ...M, ...f } }])).created[0];

test('crear, editar, borrar; y al reabrir sigue todo', async () => {
  const idb = new IDBFactory(), e = await open(idb), id = await add(e); assert.equal(e.get(id).amount, 1200); assert.equal(e.pending, 1);
  await e.run([{ do: 'edit', id, changes: { amount: 5 } }]); assert.equal(await e.run([{ do: 'edit', id, changes: { amount: 5 } }]), null, 'sin cambios no hay operación'); assert.equal(e.pending, 2);
  const two = await add(e); await e.run([{ do: 'delete', id: two }]); assert.deepEqual(e.all('movement').map((m) => m.id), [id]); assert.deepEqual(e.all('tag'), []);
  const { device } = e; e.close(); const f = await open(idb); assert.equal(f.device, device); assert.equal(f.get(id).amount, 5); assert.equal(f.get(two), null); assert.equal(f.pending, 4); assert.ok(f.canUndo);
  const q = await f.queue(); assert.deepEqual(q.map((x) => x.ops[0].kind), ['create', 'edit', 'create', 'delete']); const st = q.flatMap((x) => x.ops.map((o) => o.stamp)); assert.deepEqual([...st].sort(), st);
});
test('deshacer y rehacer en cadena; un cambio nuevo vacía lo rehacible', async () => {
  const e = await open(), id = await add(e); for (const amount of [2, 3]) await e.run([{ do: 'edit', id, changes: { amount } }]);
  assert.ok(!e.canRedo); await e.undo(); assert.equal(e.get(id).amount, 2); await e.undo(); assert.equal(e.get(id).amount, 1200); assert.equal((await e.undo()).done, true); assert.equal(e.get(id), null); assert.ok(!e.canUndo);
  assert.deepEqual(await e.undo(), { done: false, clash: [], group: null, of: null });
  for (const v of [1200, 2, 3]) { assert.ok(e.canRedo); await e.redo(); assert.equal(e.get(id).amount, v); } assert.ok(!e.canRedo); assert.equal((await e.redo()).done, false);
  await e.undo(); await e.run([{ do: 'edit', id, changes: { note: 'n' } }]); assert.ok(!e.canRedo); await e.undo(); assert.equal(e.get(id).note, null); assert.equal(e.get(id).amount, 2);
});
test('un grupo se guarda y se deshace entero', async () => {
  const e = await open(), r = await e.run([{ do: 'create', entity: 'tag', id: 'ocio', fields: { name: 'Ocio', kind: 'expense', icon: 'x', color: '#000000' } }, { do: 'create', entity: 'movement', id: 'mov1', fields: { ...M, tags: ['ocio'] } }, { do: 'edit', id: 'mov1', changes: { amount: 7 } }]);
  assert.deepEqual(r.created, ['ocio', 'mov1']); assert.equal(e.get('mov1').amount, 7); assert.equal((await e.queue()).length, 1); await e.undo(); assert.equal(e.get('ocio'), null); assert.equal(e.get('mov1'), null); await e.redo(); assert.equal(e.get('mov1').amount, 7);
});
test('si algo falla a mitad, no queda nada a medias', async () => {
  const e = await open(), id = await add(e), before = JSON.stringify([e.all('movement'), await e.queue(), await e.history()]);
  for (const bad of [{ do: 'edit', id, changes: { amount: -1 } }, { do: 'edit', id: 'nada', changes: {} }, { do: 'create', entity: 'movement', id, fields: M }, { do: 'create', entity: 'nada', fields: {} }, { do: 'delete', id: 'nada' }])
    await assert.rejects(e.run([{ do: 'edit', id, changes: { amount: 99 } }, { do: 'create', entity: 'movement', fields: M }, bad]), JSON.stringify(bad));
  assert.equal(JSON.stringify([e.all('movement'), await e.queue(), await e.history()]), before);
  await e.run([{ do: 'delete', id }]); await assert.rejects(e.run([{ do: 'edit', id, changes: { amount: 1 } }]), /ya no existe/); await e.run([{ do: 'restore', id }]); assert.equal(await e.run([{ do: 'restore', id }]), null); assert.equal(e.get(id).amount, 1200);
});
test('cierre brusco en cualquier punto del guardado: o todo o nada', async () => {
  // Corta la transacción tras cada una de sus escrituras y comprueba que al reabrir los almacenes cuadran.
  const probe = await open(), { IDBObjectStore } = await import('fake-indexeddb'); const put = IDBObjectStore.prototype.put, addTo = IDBObjectStore.prototype.add; let left = Infinity, cuts = 0;
  const wrap = (f) => function (...a) { if (left-- <= 0) { this.transaction.abort(); throw new Error('corte'); } return f.apply(this, a); };
  probe.close(); IDBObjectStore.prototype.put = wrap(put); IDBObjectStore.prototype.add = wrap(addTo);
  try {
    for (let n = 0; n < 12; n++) {
      const idb = new IDBFactory(); left = Infinity; const e = await open(idb), id = await add(e); left = n; let ok = true;
      try { await e.run([{ do: 'edit', id, changes: { amount: 5 } }, { do: 'create', entity: 'movement', fields: M }]); } catch { ok = false; cuts++; }
      left = Infinity; e.close(); const f = await open(idb); assert.equal(f.get(id).amount, ok ? 5 : 1200); assert.equal(f.all('movement').length, ok ? 2 : 1); assert.equal((await f.queue()).length, ok ? 2 : 1); assert.equal((await f.history()).length, ok ? 3 : 1); assert.equal(f.pending, ok ? 3 : 1); f.close();
    }
  } finally { IDBObjectStore.prototype.put = put; IDBObjectStore.prototype.add = addTo; }
  assert.ok(cuts >= 6, `solo ${cuts} cortes`);
});
test('dos pestañas: no repiten marca y cada una ve lo de la otra', async () => {
  const idb = new IDBFactory(), chans = []; const chan = () => { const c = { onmessage: null, close() {}, postMessage(m) { for (const o of chans) if (o !== c) o.onmessage?.({ data: structuredClone(m) }); } }; chans.push(c); return c; };
  const a = await open(idb, { channel: chan(), now: () => 1000 }), b = await open(idb, { channel: chan(), now: () => 1000 }); assert.equal(a.device, b.device); let seen = 0; b.subscribe(() => seen++);
  await Promise.all([1, 2, 3, 4].flatMap((n) => [add(a, { amount: n }), add(b, { amount: n })])); await new Promise((r) => setTimeout(r, 50));
  assert.equal(a.all('movement').length, 8); assert.equal(b.all('movement').length, 8); assert.ok(seen > 4); const st = (await a.history()).map((h) => h.stamp); assert.equal(new Set(st).size, 8);
  await a.undo(); await new Promise((r) => setTimeout(r, 20)); assert.equal(b.all('movement').length, 7); assert.ok(b.canRedo);
});
test('avisos: se puede dejar de escuchar', async () => { const e = await open(), got = []; const off = e.subscribe((ids) => got.push(ids)); const id = await add(e); off(); await add(e); assert.deepEqual(got, [[id]]); });
test('histórico: de lo más reciente a lo más antiguo, con límite', async () => { const e = await open(); for (const n of [1, 2, 3]) await add(e, { amount: n }); assert.deepEqual((await e.history(2)).map((h) => h.op.after.amount), [3, 2]); assert.equal((await e.history())[0].status, 'pending'); });
test('deshacer desde el histórico un cambio antiguo avisa si se pisaría otro', async () => {
  const e = await open(), id = await add(e), a = await e.run([{ do: 'edit', id, changes: { amount: 2, note: 'a' } }]); await e.run([{ do: 'edit', id, changes: { amount: 3 } }]);
  const r = await e.undoGroup(a.group); assert.equal(r.done, false); assert.deepEqual(r.clash, [{ field: 'amount', current: 3, target: 1200, id }]); assert.equal(e.get(id).amount, 3); assert.equal(e.get(id).note, 'a');
  const f = await e.undoGroup(a.group, { force: true }); assert.deepEqual([f.done, f.clash], [true, []]); assert.equal(e.get(id).amount, 1200); assert.equal(e.get(id).note, null); await e.undo(); assert.equal(e.get(id).amount, 3);
  assert.equal((await e.undoGroup('no-existe')).done, false);
});
test('la pila de deshacer tiene un límite', async () => { const e = await open(), id = await add(e); for (let i = 1; i <= 105; i++) await e.run([{ do: 'edit', id, changes: { amount: i } }]); let n = 0; while ((await e.undo()).done) n++; assert.equal(n, 100); assert.equal(e.get(id).amount, 5); });
test('borrar los datos del dispositivo', async () => { const idb = new IDBFactory(), e = await open(idb); await add(e); await e.destroy(); const f = await open(idb); assert.equal(f.all('movement').length, 0); assert.notEqual(f.device, e.device); });
test('propiedad: tras cualquier secuencia, deshacer todo vuelve al principio y rehacer todo al final', async () => {
  const act = fc.oneof(fc.record({ do: fc.constant('create'), amount: fc.integer({ min: 1, max: 9 }) }), fc.record({ do: fc.constant('edit'), i: fc.nat(5), amount: fc.integer({ min: 1, max: 9 }) }), fc.record({ do: fc.constant('delete'), i: fc.nat(5) }));
  await fc.assert(fc.asyncProperty(fc.array(act, { maxLength: 14 }), async (list) => {
    const e = await open(); for (const a of list) { const l = e.all('movement'), id = l.length ? l[a.i % l.length]?.id : null; if (a.do === 'create') await add(e, { amount: a.amount }); else if (id) await e.run([a.do === 'edit' ? { do: 'edit', id, changes: { amount: a.amount } } : { do: 'delete', id }]); }
    const snap = () => e.all('movement').map((m) => [m.id, m.amount]).sort(), end = snap(); while ((await e.undo()).done); assert.deepEqual(snap(), []); while ((await e.redo()).done); assert.deepEqual(snap(), end); e.close();
  }), { numRuns: Math.min(60, Number(process.env.FC_RUNS ?? 60)) });
});

test('una pestaña con versión más nueva no se queda bloqueada', async () => {
  const idb = new IDBFactory(), e = await open(idb); await add(e);
  await new Promise((ok, ko) => { const r = idb.open('x', 3); r.onsuccess = ok; r.onerror = ko; r.onblocked = () => ko(new Error('bloqueada')); }); await assert.rejects(add(e));
  await assert.rejects(open(idb), { name: 'VersionError' });
});
test('sin canal ni identificador dado, cada dispositivo es distinto', () => { const l = new Set(Array.from({ length: 200 }, randomId)); assert.equal(l.size, 200); for (const x of l) assert.match(x, /^[0-9a-z]{24}$/); });
test('deshacer desde el histórico vacía lo rehacible y se puede deshacer', async () => {
  const e = await open(), a = await e.run([{ do: 'create', entity: 'movement', fields: M }]); await add(e); await e.undo(); assert.ok(e.canRedo); await e.undoGroup(a.group); assert.ok(!e.canRedo); assert.equal(e.all('movement').length, 0); await e.undo(); assert.equal(e.all('movement').length, 1);
});
test('histórico por grupos: los grandes no se parten y se sabe qué deshace qué', async () => {
  const e = await open(), one = await add(e); await e.run(Array.from({ length: 12 }, (_, i) => ({ do: 'create', entity: 'tag', fields: { name: `c${i}`, kind: 'expense', icon: 'x', color: '#000000' } }))); await e.undo(); await e.run([{ do: 'edit', id: one, changes: { amount: 3 } }]);
  const g = await e.groups(); assert.deepEqual(g.map((x) => [x.count, x.ops[0].kind, x.status]), [[1, 'edit', 'pending'], [12, 'delete', 'pending'], [12, 'create', 'pending'], [1, 'create', 'pending']]); assert.equal(g[1].undoes, g[2].group); assert.equal(g[0].undoes, null); assert.deepEqual((await e.groups(2)).map((x) => x.count), [1, 12]); assert.equal(await e.countOf(g[2].group), 12); assert.equal(await e.countOf('nada'), 0); assert.equal(e.get(g[2].ops[0].entityId), null); assert.equal(e.peek(g[2].ops[0].entityId).name, 'c0'); assert.equal(e.peek('nada'), null); assert.equal(e.notices, 0); await e.seeNotices();
});
test('un grupo se deshace en orden inverso: dos cambios seguidos del mismo campo no chocan entre sí', async () => {
  const e = await open(), id = await add(e), g = await e.run([{ do: 'edit', id, changes: { amount: 5 } }, { do: 'edit', id, changes: { amount: 7 } }]); assert.deepEqual(await e.undoGroup(g.group).then((r) => [r.done, r.clash]), [true, []]); assert.equal(e.get(id).amount, 1200); await e.undo(); assert.equal(e.get(id).amount, 7); await e.undo(); assert.equal(e.get(id).amount, 1200);
});
test('«set» crea, cambia o recupera según lo que haya', async () => {
  const e = await open(), set = (theme) => e.run([{ do: 'set', entity: 'prefs', id: 'preferencias', fields: { theme } }]); await set('menta'); assert.equal(e.get('preferencias').theme, 'menta'); assert.equal(await set('menta'), null); await set('noche'); assert.equal(e.get('preferencias').theme, 'noche'); await e.run([{ do: 'delete', id: 'preferencias' }]); await set('coral'); assert.equal(e.get('preferencias').theme, 'coral'); await e.undo(); assert.equal(e.get('preferencias'), null);
});
test('lo que no hace la persona a propósito se guarda y se envía, pero «Deshacer» no lo ve', async () => {
  const e = await open(), set = (/** @type {any} */ fields, /** @type {any} */ o) => e.run([{ do: 'set', entity: 'prefs', id: 'preferencias', fields }], o); await set({ theme: 'menta' }); const pending = e.pending; await set({ tutorial: true }, { track: false }); assert.equal(e.pending, pending + 1);
  await e.undo(); assert.deepEqual([e.get('preferencias'), e.peek('preferencias').tutorial, e.canUndo], [null, true, false]);
});
/** Una base como las que dejó la versión de categorías: un gasto enviado, otro por enviar y un cambio que el servidor rechazó. */
async function oldBase(idb) {
  const D = 'aaaaaa', v1 = (n, x) => ({ id: `oper-${n}`, v: 1, group: `grup-${n}`, stamp: stampOf(n, 0, D), undoes: null, kind: 'create', entity: 'movement', entityId: `mov-${n}`, before: {}, after: { ...M, category: 'cat-casa' }, base: {}, ...x });
  const cat = v1(1, { entity: 'category', entityId: 'cat-casa', after: { name: 'Casa', kind: 'expense', icon: 'house', color: '#4a7fd6' } }), sent = v1(2), edit = v1(3, { kind: 'edit', entityId: 'mov-2', before: { category: 'cat-casa' }, after: { category: 'cat-ocio' }, base: { category: stampOf(2, 0, D) } }), waiting = v1(4), bad = v1(5);
  const row = (op, status, conflicts = []) => ({ op, id: op.id, group: op.group, entityId: op.entityId, stamp: op.stamp, status, seq: null, conflicts, error: null }), db = await new Promise((ok, ko) => {
    const r = idb.open('x', 1); r.onerror = () => ko(r.error); r.onsuccess = () => ok(r.result);
    r.onupgradeneeded = () => { const b = r.result; b.createObjectStore('meta'); for (const n of ['recs', 'server']) b.createObjectStore(n, { keyPath: 'id' }); const o = b.createObjectStore('ops', { keyPath: 'id' }); for (const i of ['group', 'entityId', 'stamp']) o.createIndex(i, i); b.createObjectStore('queue', { keyPath: 'n', autoIncrement: true }); };
  });
  const t = db.transaction(['meta', 'recs', 'server', 'ops', 'queue'], 'readwrite'), s = (n) => t.objectStore(n), casa = applyOp(null, cat), one = applyOp(null, sent);
  s('meta').put(D, 'device'); s('meta').put(stampOf(5, 0, D), 'last'); s('meta').put(['grup-2', 'grup-3', 'grup-4'], 'undo'); s('meta').put([{ group: 'grup-5', error: 'No cabe', ops: [bad] }], 'rejected');
  for (const r of [casa, one]) s('server').put(r); for (const r of [casa, applyOp(one, edit), applyOp(null, waiting)]) s('recs').put(r);
  for (const x of [row(cat, 'synced'), row(sent, 'synced'), row(edit, 'pending', [{ field: 'category', winner: 'op', op: 'cat-ocio', current: 'cat-casa' }]), row(waiting, 'pending'), row(bad, 'rejected')]) s('ops').put(x); s('queue').add({ group: 'grup-3', ops: [edit] }); s('queue').add({ group: 'grup-4', ops: [waiting] });
  await new Promise((ok) => { t.oncomplete = ok; }); db.close(); return { edit, waiting, bad };
}
test('un dispositivo con categorías se actualiza a tags sin perder nada, ni lo que estaba por enviar', async () => {
  const idb = new IDBFactory(), { edit, waiting, bad } = await oldBase(idb), e = await open(idb, { now: () => 1000 }); assert.equal(e.device, 'aaaaaa'); assert.deepEqual(e.all('tag').map((c) => c.name), ['Casa']); assert.deepEqual(e.all('category'), []); assert.deepEqual(e.all('movement').map((m) => [m.id, m.tags, m.category]), [['mov-2', ['cat-ocio'], undefined], ['mov-4', ['cat-casa'], undefined]]);
  assert.equal(e.pending, 2); assert.deepEqual((await e.queue()).map((q) => [q.group, q.ops]), [['grup-3', [upgradeOp(edit)]], ['grup-4', [upgradeOp(waiting)]]]); assert.deepEqual((await e.problems()).map((x) => [x.error, x.ops]), [['No cabe', [upgradeOp(bad)]]]);
  const h = await e.history(); assert.ok(h.every((x) => x.op.v === 2)); assert.deepEqual(h.find((x) => x.id === 'oper-3').conflicts, [{ field: 'tags', winner: 'op', op: ['cat-ocio'], current: ['cat-casa'] }]);
  await e.undo(); await e.undo(); assert.deepEqual(e.get('mov-2').tags, ['cat-casa'], 'lo hecho antes de actualizar se puede deshacer'); assert.equal(e.get('mov-4'), null);
  e.close(); const f = await open(idb); assert.deepEqual(f.get('mov-2').tags, ['cat-casa']); assert.equal(f.pending, 4);
});
test('cambiar los tags por los mismos no cuenta como cambio', async () => { const e = await open(), id = await add(e, { tags: ['cat-casa', 'cat-ocio'] }); assert.equal(await e.run([{ do: 'edit', id, changes: { tags: ['cat-casa', 'cat-ocio'] } }]), null); assert.ok(await e.run([{ do: 'edit', id, changes: { tags: ['cat-ocio', 'cat-casa'] } }]), 'el orden sí: el primero da el icono'); await e.undo(); assert.deepEqual(e.get(id).tags, ['cat-casa', 'cat-ocio']); });
