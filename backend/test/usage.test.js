import test from 'node:test';
import assert from 'node:assert/strict';
import { KEEP_DAYS, purgeUsage } from '../src/usage.js';
import { createOp, editOp, applyOp } from '../../shared/src/ops.js';
import { stampOf } from '../../shared/src/hlc.js';
import { start } from './helpers.js';

const A = (i, x = {}) => ({ id: `intento-${i}00000`, day: '2026-12-26', mode: 'create', type: 'expense', origin: 'inicio', device: 'movil', online: true, version: '2026.12.26', ms: 3000, result: 'saved', steps: [{ c: 'cifra', a: 'tap', t: 900, n: 2 }, { c: 'categoria', a: 'tap', t: 3000, n: 1 }], ...x });
const rows = (s) => s.db.all('SELECT * FROM usage ORDER BY id');

test('guarda los intentos una vez, con sus toques, y lo que pasó después', async (t) => {
  const s = await start(t), c = await s.user('oga'), other = await s.user('ana'); assert.equal((await s.client().post('/api/usage', { items: [A(1)] })).status, 401);
  assert.deepEqual((await c.post('/api/usage', { items: [A(1), A(2, { day: '2199-01-01' }), { id: A(1).id, after: 'undone' }] })).body, { stored: 3 }); assert.deepEqual((await c.post('/api/usage', { items: [A(1), { id: A(1).id, after: 'corrected' }] })).body, { stored: 0 });
  assert.deepEqual((await other.post('/api/usage', { items: [{ id: A(2).id, after: 'undone' }] })).body, { stored: 0 }, 'no toca lo de otro'); const [a, b] = rows(s); assert.equal(a.taps, 4); assert.equal(a.after, 'undone'); assert.equal(b.after, null); assert.notEqual(b.day, '2199-01-01'); assert.deepEqual(JSON.parse(a.steps), A(1).steps);
});
test('un importe o una nota se rechazan, y con ellos todo el envío', async (t) => {
  const s = await start(t), c = await s.user('oga'); for (const items of [undefined, [], 'x', Array(101).fill(A(1)), [A(1), A(2, { amount: 1250 })], [A(1, { note: 'pan' })], [A(1, { steps: [{ c: 'nota', a: 'fill', t: 1, n: 1, v: 'pan' }] })]]) assert.equal((await c.post('/api/usage', { items })).status, 400); assert.equal(rows(s).length, 0);
});
test('quien la desactiva no deja rastro', async (t) => {
  const s = await start(t), c = await s.user('oga'), dev = 'dispositivo1', m = (i, group) => ({ id: `operacion-${i}`, group, stamp: stampOf(Date.now(), i, dev) }); await c.post('/api/sync', { v: 2, device: dev, cursor: null, groups: [] });
  const rec = JSON.parse(s.db.get("SELECT body FROM records WHERE id='preferencias'").body), off = editOp(rec, { usage: false }, m(1, 'grupo-1')), on = editOp(applyOp(rec, off), { usage: true }, m(2, 'grupo-2')); const send = (op) => c.post('/api/sync', { v: 2, device: dev, cursor: 0, groups: [{ group: op.group, ops: [op] }] });
  assert.equal((await send(off)).body.acks[0].error, undefined); assert.deepEqual((await c.post('/api/usage', { items: [A(1)] })).body, { stored: 0 }); assert.equal(rows(s).length, 0); await send(on); assert.deepEqual((await c.post('/api/usage', { items: [A(1)] })).body, { stored: 1 }); assert.ok(createOp);
});
test('pasado el plazo queda el total por día y se borra el detalle', async (t) => {
  const s = await start(t), c = await s.user('oga'), now = Date.parse('2026-12-26T12:00:00Z'), old = new Date(now - (KEEP_DAYS + 1) * 864e5).toISOString().slice(0, 10), edge = new Date(now - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  await c.post('/api/usage', { items: [A(1, { day: old }), A(2, { day: old, ms: 1000 }), A(3, { day: old, result: 'cancelled' }), A(4, { day: edge }), { id: A(1).id, after: 'undone' }] }); assert.equal(purgeUsage(s.db, now), 3); assert.equal(purgeUsage(s.db, now), 0); assert.deepEqual(rows(s).map((x) => x.id), [A(4).id]);
  const d = () => s.db.all('SELECT result, n, ms, taps, fixed FROM usage_daily ORDER BY result').map((x) => ({ ...x })); assert.deepEqual(d(), [{ result: 'cancelled', n: 1, ms: 3000, taps: 4, fixed: 0 }, { result: 'saved', n: 2, ms: 4000, taps: 8, fixed: 1 }]); await c.post('/api/usage', { items: [A(5, { day: old })] }); purgeUsage(s.db, now); assert.equal(d()[1].n, 3);
});
