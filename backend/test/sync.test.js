import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import fc from 'fast-check';
import { openEngine } from '../../shared/client/engine.js';
import { createSync, SyncError } from '../../shared/client/sync.js';
import { applyOp, createOp, editOp, OP_VERSION } from '../../shared/src/ops.js';
import { stampOf } from '../../shared/src/hlc.js';
import { PREFS_ID } from '../../shared/src/schema.js';
import { repeatFields, repeatId, repeatStamp } from '../../shared/src/repeat.js';
import { DEFAULT_ACCOUNT } from '../../shared/src/seed.js';
import { rebuild } from '../src/sync.js';
import { start } from './helpers.js';

const M = { type: 'expense', amount: 1200, date: '2026-12-26', account: DEFAULT_ACCOUNT, tags: ['cat-ocio'] };
/** Dispositivo completo contra el servidor real. `net` decide qué pasa con cada petición. */
async function device(c, { now, idb = new IDBFactory(), label = 'Móvil' } = {}) {
  const engine = await openEngine({ name: 'x', idb, now }), net = { mode: 'ok', sent: 0 };
  const s = createSync({ engine, label, send: async (body) => {
    const mode = typeof net.mode === 'function' ? net.mode() : net.mode; net.sent++;
    if (mode === 'down') throw new SyncError(0, 'sin red');
    const r = await c.post('/api/sync', body);
    if (mode === 'twice') await c.post('/api/sync', body);
    if (mode === 'lost') throw new SyncError(0, 'se perdió la respuesta');
    return { status: r.status, body: r.body };
  } });
  const add = async (f = {}) => (await engine.run([{ do: 'create', entity: 'movement', fields: { ...M, ...f } }])).created[0];
  return { engine, net, sync: () => s.sync(), add, edit: (id, changes) => engine.run([{ do: 'edit', id, changes }]), get: (id) => engine.get(id), idb };
}
const all = (e) => ['movement', 'tag', 'account'].flatMap((x) => e.all(x)).sort((a, b) => (a.id < b.id ? -1 : 1));
const server = (s, user) => { const out = [...rebuild(s.db, user).values()].sort((a, b) => (a.id < b.id ? -1 : 1)); assert.deepEqual(s.db.all('SELECT body FROM records WHERE user_id=? ORDER BY id', user).map((r) => JSON.parse(r.body)), out, 'los registros coinciden con el histórico'); return out; };

test('primera sincronización: trae los datos de partida una sola vez', async (t) => {
  const s = await start(t), c = await s.user('oga'), a = await device(c), b = await device(c); await a.sync(); await b.sync(); await a.sync();
  assert.equal(a.engine.all('tag').length, 15); assert.equal(a.engine.all('account').length, 1); assert.deepEqual(all(a.engine), all(b.engine)); server(s, c.user.id);
});
test('lo elegido antes de la primera sincronización no lo pisan los datos de partida', async (t) => {
  const s = await start(t), c = await s.user('oga'), a = await device(c, { now: () => Date.now() - 5000 }), b = await device(c); await a.engine.run([{ do: 'create', entity: 'prefs', id: PREFS_ID, fields: { theme: 'ciruela' } }]); await a.sync(); await b.sync();
  for (const d of [a, b]) assert.equal(d.get(PREFS_ID).theme, 'ciruela'); server(s, c.user.id);
});
test('preferencias cambiadas justo cuando llega la primera sincronización: no fallan ni se pierden', async (t) => {
  const s = await start(t), c = await s.user('oga'), a = await device(c), set = (theme) => a.engine.run([{ do: 'set', entity: 'prefs', id: PREFS_ID, fields: { theme } }]);
  await Promise.all([a.sync(), ...Array.from({ length: 30 }, async (_, i) => { await new Promise((r) => setTimeout(r, i)); await set(`tema-${i}`); })]); await a.sync(); assert.equal(a.get(PREFS_ID).theme, 'tema-29'); assert.equal(a.engine.rejected, 0);
  await a.engine.run([{ do: 'delete', id: PREFS_ID }]); await set('ciruela'); assert.equal(a.get(PREFS_ID).theme, 'ciruela'); await a.engine.undo(); assert.equal(a.get(PREFS_ID), null); await a.sync(); server(s, c.user.id);
});
test('lo apuntado sin red llega al otro dispositivo', async (t) => {
  const s = await start(t), c = await s.user('oga'), a = await device(c), b = await device(c); a.net.mode = 'down'; const id = await a.add({ note: 'pan' }); await a.edit(id, { amount: 90 }); await assert.rejects(a.sync(), { status: 0 }); assert.equal(a.engine.pending, 2); assert.equal(a.get(id).amount, 90);
  a.net.mode = 'ok'; await a.sync(); assert.equal(a.engine.pending, 0); await b.sync(); assert.equal(b.get(id).amount, 90); assert.equal(b.get(id).note, 'pan');
  await b.engine.run([{ do: 'delete', id }]); await b.sync(); await a.sync(); assert.equal(a.get(id), null); await b.engine.undo(); await b.sync(); await a.sync(); assert.equal(a.get(id).amount, 90); assert.deepEqual((await a.engine.history()).slice(0, 2).map((h) => [h.status, h.op.kind]), [['synced', 'restore'], ['synced', 'delete']]);
});
test('respuesta perdida o envío repetido: nada se duplica', async (t) => {
  const s = await start(t), c = await s.user('oga'), a = await device(c); await a.sync(); const n = () => s.db.get("SELECT COUNT(*) n FROM ops WHERE device<>'servidor0'").n;
  const id = await a.add(); a.net.mode = 'lost'; await assert.rejects(a.sync()); assert.equal(n(), 1); assert.equal(a.engine.pending, 1); a.net.mode = 'twice'; await a.edit(id, { amount: 3 }); await a.sync(); assert.equal(n(), 2); assert.equal(a.engine.pending, 0); assert.equal(a.get(id).amount, 3);
});
test('conflicto: gana el último, el otro queda anotado en los dos dispositivos', async (t) => {
  const s = await start(t), c = await s.user('oga'); let now = Date.now(); const a = await device(c, { now: () => now }), b = await device(c, { now: () => now }); const id = await a.add(); await a.sync(); await b.sync();
  now += 1000; await a.edit(id, { amount: 1, note: 'a' }); now += 1000; await b.edit(id, { amount: 2, date: '2026-12-01' }); await b.sync(); await a.sync(); await b.sync();
  for (const d of [a, b]) { const { amount, note, date } = d.get(id); assert.deepEqual([amount, note, date], [2, 'a', '2026-12-01']); const h = (await d.engine.history()).filter((x) => x.conflicts.length); assert.equal(h.length, 1); assert.deepEqual(h[0].conflicts, [{ field: 'amount', winner: 'current', op: 1, current: 2 }]); assert.equal(d.engine.notices, 1); await d.engine.seeNotices(); assert.equal(d.engine.notices, 0); }
  server(s, c.user.id);
});
test('el servidor rechaza un grupo: se quita entero, lo que dependía de él también, y el resto sigue', async (t) => {
  const s = await start(t), c = await s.user('oga'), a = await device(c); await a.sync(); const ok1 = await a.add();
  const { created: [bad] } = await a.engine.run([{ do: 'create', entity: 'movement', fields: { ...M, tags: ['no-existe'] } }, { do: 'edit', id: ok1, changes: { amount: 5 } }]); await a.edit(bad, { amount: 7 }); const ok2 = await a.add({ amount: 8 }); assert.equal(a.get(ok1).amount, 5);
  await a.sync(); assert.equal(a.get(bad), null); assert.equal(a.get(ok1).amount, 1200, 'el grupo se deshace entero'); assert.equal(a.get(ok2).amount, 8); assert.equal(a.engine.pending, 0);
  const p = await a.engine.problems(); assert.deepEqual(p.map((x) => x.error), ['No existe lo que indica «tags»', 'El dato que se cambia no existe']); assert.equal(a.engine.rejected, 2); await a.engine.dismiss(p[0].group); assert.equal(a.engine.rejected, 1);
  await a.engine.undo(); assert.equal(a.get(ok2), null); await a.engine.undo(); assert.equal(a.get(ok1), null, 'lo rechazado ya no está en la pila de deshacer');
});
test('reloj adelantado: corrige sus marcas y no gana por ello', async (t) => {
  const s = await start(t), c = await s.user('oga'), b = await device(c), a = await device(c, { now: () => Date.now() + 30 * 864e5 }); await b.sync(); const id = await b.add(); await b.sync();
  a.net.mode = 'down'; const mine = await a.add(); await a.edit(mine, { amount: 6 }); await a.engine.run([{ do: 'delete', id: mine }]); await a.engine.undo(); a.net.mode = 'ok'; await a.sync(); assert.equal(a.get(mine).amount, 6); assert.equal(a.get(id).amount, 1200); assert.equal(a.engine.pending, 0);
  await a.edit(id, { amount: 1 }); await a.sync(); await b.sync(); assert.equal(b.get(id).amount, 1); await new Promise((r) => setTimeout(r, 5)); await b.edit(id, { amount: 2 }); await b.sync(); await a.sync(); assert.equal(a.get(id).amount, 2); await a.engine.undo(); assert.ok(server(s, c.user.id).length);
});
test('cada usuario solo ve y toca lo suyo', async (t) => {
  const s = await start(t), u = await s.user('ana'), v = await s.user('luis'), a = await device(u), b = await device(v), id = await a.add({ note: 'secreto' }); await a.sync(); await b.sync(); assert.equal(b.get(id), null); assert.ok(!JSON.stringify((await v.get('/api/history')).body).includes('secreto'));
  const r = applyOp(null, createOp('movement', id, M, { id: 'op-01', group: 'gr-01', stamp: stampOf(1, 0, 'zzzzzz') })), op = editOp(r, { amount: 1 }, { id: 'op-02', group: 'gr-02', stamp: stampOf(Date.now(), 0, 'zzzzzz') });
  const x = await v.post('/api/sync', { v: OP_VERSION, device: 'zzzzzz', cursor: 0, groups: [{ group: 'gr-02', ops: [op] }] }); assert.match(x.body.acks[0].error, /no existe/); await a.sync(); assert.equal(a.get(id).amount, 1200);
  assert.equal((await s.client().post('/api/sync', {})).status, 401); assert.equal((await s.client().get('/api/history')).status, 401);
});
test('peticiones mal formadas', async (t) => {
  const s = await start(t), c = await s.user('oga'), ok = { v: OP_VERSION, device: 'aaaaaa', cursor: null, groups: [] }; assert.equal((await c.post('/api/sync', ok)).status, 200);
  for (const b of [{ device: 'X' }, { device: 'servidor0' }, { device: 3 }, { cursor: -1 }, { cursor: 'a' }, { cursor: undefined }, { groups: null }, { groups: [null] }, { groups: [{ group: 'x', ops: [] }] }, { groups: [{ ops: [1] }] }, { label: 'x'.repeat(61) }]) assert.equal((await c.post('/api/sync', { ...ok, ...b })).status, 400, JSON.stringify(b));
  assert.equal((await c.post('/api/sync', { ...ok, groups: [{ group: 'x', ops: Array(20_001).fill(0) }] })).status, 413);
  const op = createOp('movement', 'm-01', M, { id: 'op-01', group: 'gr-01', stamp: stampOf(5, 0, 'aaaaaa') }), go = async (o, group = 'gr-01') => (await c.post('/api/sync', { ...ok, groups: [{ group, ops: [o] }] })).body.acks[0].error;
  assert.match(await go({ ...op, after: { ...M, amount: 0 } }), /amount/); assert.match(await go(null), /no válida/); assert.match(await go(op, 'otro'), /no corresponde/); assert.match(await go({ ...op, stamp: stampOf(5, 0, 'bbbbbb') }), /no corresponde/); assert.match(await go({ ...op, entityId: 'cat-ocio' }), /otro tipo/); assert.equal(await go(op), undefined);
  assert.equal((await c.get('/api/history?before=x')).status, 400);
});
test('mucho de golpe: por páginas y con un grupo grande', async (t) => {
  const s = await start(t), c = await s.user('oga'), a = await device(c), b = await device(c); await b.sync(); await a.engine.run(Array.from({ length: 2500 }, (_, i) => ({ do: 'create', entity: 'movement', fields: { ...M, amount: i + 1 } }))); for (let i = 0; i < 3; i++) await a.add();
  a.net.sent = 0; await a.sync(); assert.equal(a.net.sent, 2, 'el grupo grande va solo'); b.net.sent = 0; await b.sync(); assert.equal(b.net.sent, 2, 'recibe en dos páginas'); assert.equal(b.engine.all('movement').length, 2503); assert.deepEqual(all(a.engine), all(b.engine));
  for (let i = 0; i < 45; i++) await a.add(); await a.sync(); const h = (await c.get('/api/history')).body; assert.equal(h.items.length, 40); assert.equal(h.more, true); const p2 = (await c.get(`/api/history?before=${h.items.at(-1).seq}`)).body; assert.equal(p2.items[0].seq, h.items.at(-1).seq - 1); assert.deepEqual(Object.values(h.devices), ['Móvil', 'Móvil']);
});
test('errores del servidor y sesión caducada no pierden nada', async (t) => {
  const s = await start(t), c = await s.user('oga'), a = await device(c), id = await a.add(), k = c.cookie; c.cookie = ''; await assert.rejects(a.sync(), { status: 401, message: /Inicia sesión/ }); assert.equal(a.engine.pending, 1); c.cookie = k; const [p, q] = [a.sync(), a.sync()]; assert.equal(p, q, 'no se solapan'); await p; assert.equal(a.engine.pending, 0); assert.ok(a.get(id));
  const z = createSync({ engine: a.engine, send: async () => ({ status: 500, body: null }) }); await assert.rejects(z.sync(), { status: 500 });
});
test('un dispositivo reinstalado recupera todo', async (t) => { const s = await start(t), c = await s.user('oga'), a = await device(c), id = await a.add(); await a.sync(); await a.engine.destroy(); const b = await device(c, { idb: a.idb }); await b.sync(); assert.equal(b.get(id).amount, 1200); });

test('propiedad: tres dispositivos, red mala y acciones al azar acaban iguales y sin perder nada', async (t) => {
  const s = await start(t, { SIGNUP_MAX_PER_HOUR: '1000000' }); let n = 0; // un usuario por caso, y de noche son miles
  const step = fc.record({ d: fc.nat(2), what: fc.constantFrom('add', 'add', 'edit', 'edit', 'edit', 'delete', 'undo', 'redo', 'sync', 'sync', 'bad'), i: fc.nat(9), v: fc.integer({ min: 1, max: 9 }), net: fc.constantFrom('ok', 'ok', 'down', 'lost', 'twice') });
  await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 5, maxLength: 40 }), async (steps) => {
    const c = await s.user(`azar${++n}`); let clock = Date.now(); const devs = await Promise.all([0, -4000, 4000].map((skew) => device(c, { now: () => clock + skew }))), created = new Set(), removed = new Set();
    for (const x of steps) {
      const d = devs[x.d]; clock += 7; const l = d.engine.all('movement').map((m) => m.id).sort(), id = l[x.i % (l.length || 1)];
      if (x.what === 'add') created.add(await d.add({ amount: x.v })); else if (x.what === 'bad') await d.add({ tags: ['no-existe'] });
      else if (x.what === 'sync') { d.net.mode = x.net; await d.sync().catch((e) => { if (e.status !== 0) throw e; }); }
      else if (x.what === 'undo' || x.what === 'redo') { await d.engine[x.what]({ force: x.v > 5 }); for (const k of created) removed.add(k); }
      else if (id) { if (x.what === 'edit') await d.edit(id, x.v % 2 ? { amount: x.v } : { note: `n${x.v}`, amount: x.v }); else { await d.engine.run([{ do: 'delete', id }]); removed.add(id); } }
    }
    for (const d of devs) d.net.mode = 'ok'; for (let i = 0; i < 2; i++) for (const d of devs) await d.sync();
    const want = server(s, c.user.id); for (const d of devs) { assert.equal(d.engine.pending, 0); assert.deepEqual(all(d.engine), all(devs[0].engine)); }
    for (const k of created) if (!removed.has(k)) assert.ok(devs[0].get(k), 'un gasto que nadie borró sigue ahí'); assert.ok(want.length >= 17); for (const d of devs) d.engine.close();
  }), { includeErrorInReport: true, numRuns: Number(process.env.FC_RUNS ?? 60), ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}) });
});

test('deshacer desde otro dispositivo un grupo entero que aquí no está', async (t) => {
  const s = await start(t), c = await s.user('oga'), other = await s.user('ana'), a = await device(c); await a.sync(); await a.engine.run(Array.from({ length: 9 }, (_, i) => ({ do: 'create', entity: 'movement', fields: { ...M, amount: i + 1 } }))); await a.sync(); const b = await device(c); await b.sync();
  const { items } = (await c.get('/api/history')).body; assert.equal(items.length, 1); assert.equal(items[0].count, 9); assert.equal(items[0].ops.length, 5); assert.equal(await b.engine.countOf(items[0].group), 0); const { ops } = (await c.get(`/api/history/${items[0].group}`)).body; assert.equal(ops.length, 9); assert.equal((await other.get(`/api/history/${items[0].group}`)).status, 404);
  assert.equal((await b.engine.undoGroup(items[0].group, { ops })).done, true); await b.sync(); await a.sync(); assert.equal(a.engine.all('movement').length, 0); const h = (await c.get('/api/history')).body.items; assert.equal(h[0].undoes, items[0].group); await b.engine.undo(); await b.sync(); await a.sync(); assert.equal(a.engine.all('movement').length, 9); server(s, c.user.id);
});
test('recurrentes: dos dispositivos sin red no lo duplican, y ninguno pisa ni resucita', async (t) => {
  const s = await start(t), c = await s.user('oga'), a = await device(c), b = await device(c), T = '2026-12-26'; await a.sync(); await b.sync();
  await a.engine.run([{ do: 'create', entity: 'rule', id: 'regla-1', fields: { type: 'expense', amount: 50000, tags: ['cat-casa'], account: DEFAULT_ACCOUNT, start: '2026-10-05', unit: 'mes', every: 1 } }]); await a.sync(); await b.sync();
  await a.engine.repeat(T); await a.edit('rec-regla-1-2026-11-05', { amount: 51000 }); await a.engine.run([{ do: 'delete', id: 'rec-regla-1-2026-12-05' }]); await b.edit('regla-1', { amount: 60000 }); await b.engine.repeat(T); assert.equal(b.engine.all('movement').length, 3);
  await a.sync(); await b.sync(); await a.sync(); assert.deepEqual(all(a.engine), all(b.engine)); assert.deepEqual(a.engine.all('movement').map((m) => [m.date, m.amount]).sort(), [['2026-10-05', 60000], ['2026-11-05', 51000]]); assert.equal(a.engine.rejected + b.engine.rejected, 0); server(s, 1);
  const n = await device(c); await n.sync(); assert.equal(await n.engine.repeat(T), null, 'un dispositivo nuevo sabe lo que se borró'); assert.deepEqual(all(n.engine), all(a.engine));
});
test('recurrentes: el servidor solo admite la marca fija en lo que crea una regla', async (t) => {
  const s = await start(t), c = await s.user('oga'); await c.post('/api/sync', { v: OP_VERSION, device: 'aaaaaa', cursor: null, groups: [] }); const rule = createOp('rule', 'regla-1', { type: 'expense', amount: 5, account: DEFAULT_ACCOUNT, start: '2026-12-01', unit: 'mes', every: 1 }, { id: 'op-r1', group: 'gr-r1', stamp: stampOf(Date.now(), 0, 'aaaaaa') });
  const send = async (op) => (await c.post('/api/sync', { v: OP_VERSION, device: 'aaaaaa', cursor: 0, groups: [{ group: op.group, ops: [op] }] })).body.acks[0].error, r = { id: 'regla-1', type: 'expense', amount: 5, account: DEFAULT_ACCOUNT }, make = (id, stamp) => createOp('movement', id, repeatFields(r, '2026-12-01'), { id: `op-${id}`, group: 'gr-m1', stamp }), good = make(repeatId('regla-1', '2026-12-01'), repeatStamp('2026-12-01'));
  assert.match(await send(good), /No existe lo que indica «rule»/); assert.equal(await send(rule), undefined); assert.match(await send(make('otro-1', repeatStamp('2026-12-01'))), /no corresponde/); assert.match(await send(make(good.entityId, stampOf(9, 0, 'regla00'))), /no corresponde/); assert.equal(await send(good), undefined); assert.equal((await c.post('/api/sync', { v: OP_VERSION, device: 'regla00', cursor: 0, groups: [] })).status, 400);
});
test('recurrentes: con el reloj adelantado no se queda en bucle ni deja apuntado lo que aún no toca', async (t) => {
  const s = await start(t), c = await s.user('oga'), DAY = 864e5, a = await device(c, { now: () => Date.now() + 30 * DAY }), first = new Date(Date.now() - 10 * DAY).toISOString().slice(0, 10); a.net.mode = 'down';
  await a.engine.run([{ do: 'create', entity: 'rule', id: 'regla-1', fields: { type: 'expense', amount: 500, account: DEFAULT_ACCOUNT, start: first, unit: 'semana', every: 1 } }]); await a.engine.repeat(); assert.equal(a.engine.all('movement').length, 6); const later = a.engine.all('movement').map((m) => m.id).sort().at(-1); await a.edit(later, { amount: 1 });
  a.net.mode = 'ok'; await a.sync(); assert.ok(a.net.sent < 6); assert.equal(a.engine.pending, 0); assert.equal(a.engine.rejected, 0); assert.equal(a.engine.all('movement').length, 2, 'quedan los de las dos fechas que ya han pasado'); assert.equal(await a.engine.repeat(), null, 'desde ahora usa el día bueno'); const b = await device(c); await b.sync(); assert.deepEqual(all(b.engine), all(a.engine)); assert.ok(server(s, c.user.id).length);
});
test('un dispositivo sin actualizar no mezcla formatos: se le avisa y conserva lo suyo para cuando se actualice', async (t) => {
  const s = await start(t), c = await s.user('oga'), op = { ...createOp('movement', 'mov-1', M, { id: 'oper-1', group: 'grup-1', stamp: stampOf(Date.now(), 0, 'aaaaaa') }), v: 1 };
  for (const v of [undefined, 1, 3]) { const r = await c.post('/api/sync', { v, device: 'aaaaaa', cursor: null, groups: [{ group: 'grup-1', ops: [op] }] }); assert.equal(r.status, 426); assert.match(r.body.error, /versión nueva/); }
  assert.equal(s.db.get('SELECT COUNT(*) n FROM ops').n, 0);
});
test('varios tags: llegan al otro dispositivo, y todos tienen que existir', async (t) => {
  const s = await start(t), c = await s.user('oga'), a = await device(c), b = await device(c); await a.sync(); const id = await a.add({ tags: ['cat-casa', 'cat-ocio'] }); await a.sync(); await b.sync(); assert.deepEqual(b.get(id).tags, ['cat-casa', 'cat-ocio']);
  await b.edit(id, { tags: [] }); await b.sync(); await a.sync(); assert.deepEqual(a.get(id).tags, []); await a.edit(id, { tags: ['cat-casa', 'no-existe'] }); await a.sync(); assert.deepEqual((await a.engine.problems()).map((x) => x.error), ['No existe lo que indica «tags»']); assert.deepEqual(a.get(id).tags, []); server(s, c.user.id);
});
