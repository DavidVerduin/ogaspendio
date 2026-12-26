import test from 'node:test';
import assert from 'node:assert/strict';
import { createScheduler } from '../client/scheduler.js';
import { seedOps } from '../src/seed.js';
import { validateOp } from '../src/ops.js';

function rig(results) {
  const waits = [], states = []; let calls = 0, fire = null;
  const s = createScheduler({ sync: async () => { calls++; const r = results.shift(); if (r) throw r; }, onState: (x) => states.push(x), everyMs: 1000, maxMs: 9000, now: () => 77, timers: { set: (f, ms) => { waits.push(ms); fire = f; return waits.length; }, clear() {} } });
  return { s, waits, states, get calls() { return calls; }, tick: () => fire() };
}
test('si va bien, repite cada cierto tiempo', async () => { const r = rig([]); await r.s.now(); await r.tick(); assert.equal(r.calls, 2); assert.deepEqual(r.waits, [1000, 1000]); assert.deepEqual(r.states.at(-1), { busy: false, error: null, lastOk: 77 }); });
test('si falla, espera cada vez más, con tope, y se recupera', async () => { const e = Object.assign(new Error('red'), { status: 0 }), r = rig([e, e, e, e, null]); await r.s.now(); assert.equal(r.states.at(-1).error, e); for (let i = 0; i < 4; i++) await r.tick(); assert.deepEqual(r.waits, [2000, 4000, 8000, 9000, 1000]); });
test('sin sesión deja de insistir hasta que se le pide', async () => { const r = rig([{ status: 401 }, null]); await r.s.now(); assert.deepEqual(r.waits, []); await r.s.now(); assert.deepEqual(r.waits, [1000]); });
test('un cambio mientras sincroniza provoca otra pasada, sin solaparse', async () => {
  let open, active = 0, max = 0, calls = 0; const s = createScheduler({ sync: async () => { calls++; max = Math.max(max, ++active); if (calls === 1) await new Promise((r) => (open = r)); active--; }, timers: { set() {}, clear() {} } });
  const p = s.now(); s.now(); s.now(); open(); await p; await new Promise((r) => setTimeout(r, 5)); assert.deepEqual([calls, max], [2, 1]); s.stop(); await s.now(); assert.equal(calls, 2);
});
test('con los temporizadores reales también para', async () => { let n = 0; const s = createScheduler({ sync: async () => { n++; }, everyMs: 5 }); await s.now(); await new Promise((r) => setTimeout(r, 40)); s.stop(); const k = n; assert.ok(k >= 3); await new Promise((r) => setTimeout(r, 25)); assert.equal(n, k); });
test('los datos de partida son válidos y no se repiten', () => { let i = 0; const l = seedOps(1_800_000_000_000, () => `id-${++i}`); for (const op of l) assert.equal(validateOp(op), null, op.entityId); assert.equal(new Set(l.map((o) => o.entityId)).size, l.length); assert.equal(new Set(l.map((o) => o.group)).size, 1); });
