/**
 * Propiedades con secuencias aleatorias. Si una falla, fast-check muestra la semilla: repítela con FC_SEED=<semilla>.
 * FC_RUNS sube el número de casos (el CI nocturno usa muchos más).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createClock } from '../src/hlc.js';
import { applyOp, conflictsOf, createOp, deleteOp, editOp, invert, isAlive, restoreOp, validateOp, view } from '../src/ops.js';

const opts = { numRuns: Number(process.env.FC_RUNS ?? 1500), ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}) };
const DEV = ['aaaaaa', 'bbbbbb', 'cccccc'], base = { type: 'expense', amount: 100, date: '2026-01-01', account: 'caja' };
const change = fc.record({ amount: fc.integer({ min: 1, max: 5 }), note: fc.constantFrom('', 'a', 'b'), date: fc.constantFrom('2026-01-01', '2026-01-02') }, { requiredKeys: [] });
/** Qué hace cada dispositivo: editar, borrar, restaurar, deshacer algo suyo o sincronizar. `skew` descuadra su reloj. */
const step = fc.record({ d: fc.integer({ min: 0, max: 2 }), what: fc.constantFrom('edit', 'edit', 'edit', 'delete', 'restore', 'undo', 'sync', 'sync'), change, pick: fc.nat(20) });
const plan = fc.record({ steps: fc.array(step, { maxLength: 25 }), skew: fc.tuple(fc.integer({ min: -50, max: 50 }), fc.integer({ min: -50, max: 50 }), fc.integer({ min: -50, max: 50 })) });

/** Varios dispositivos trabajan a la vez y sincronizan de vez en cuando. Devuelve todo lo que hicieron y el estado final de cada uno. */
function simulate({ steps, skew }) {
  let t = 1_800_000_000_000, n = 0; const all = [], create = { op: null };
  const devs = DEV.map((device, i) => ({ clock: createClock({ device, now: () => t + skew[i] }), rec: null, seen: 0, mine: [] }));
  const learn = (d) => { for (; d.seen < all.length; d.seen++) { d.clock.observe(all[d.seen].stamp); d.rec = applyOp(d.rec, all[d.seen]); } };
  const push = (d, op) => { if (!op) return; assert.equal(validateOp(op), null); d.rec = applyOp(d.rec, op); d.mine.push(op); all.push(op); };
  const m = (d) => ({ id: `op-${++n}`, group: `gr-${n}`, stamp: d.clock.next() });
  push(devs[0], (create.op = createOp('movement', 'm-01', base, m(devs[0])))); for (const d of devs) learn(d);
  for (const s of steps) {
    const d = devs[s.d]; t += 3;
    if (s.what === 'sync') learn(d);
    else if (s.what === 'edit' && isAlive(d.rec)) push(d, editOp(d.rec, s.change, m(d)));
    else if (s.what === 'delete' && isAlive(d.rec)) push(d, deleteOp(d.rec, m(d)));
    else if (s.what === 'restore' && !isAlive(d.rec)) push(d, restoreOp(d.rec, m(d)));
    else if (s.what === 'undo' && d.mine.length) push(d, invert(d.mine[s.pick % d.mine.length], d.rec, m(d)).op);
  }
  for (const d of devs) learn(d);
  return { all, finals: devs.map((d) => d.rec) };
}
const fold = (ops, r = null) => ops.reduce(applyOp, r);

test('todos los dispositivos acaban exactamente igual', () => fc.assert(fc.property(plan, (p) => {
  const { finals, all } = simulate(p); for (const f of finals) assert.deepEqual(f, finals[0]); assert.deepEqual(fold(all), finals[0]);
}), opts));

test('el orden de llegada y las repeticiones no cambian el resultado', () => fc.assert(fc.property(plan.chain((p) => { const { all } = simulate(p); return fc.tuple(fc.constant(all), fc.shuffledSubarray([...all, ...all], { minLength: all.length * 2 })); }), ([all, mixed]) => {
  assert.deepEqual(fold(mixed), fold(all));
}), opts));

test('deshacer deja lo visible como estaba, y rehacer lo recupera', () => fc.assert(fc.property(plan, change, fc.constantFrom('edit', 'delete', 'restore'), (p, c, kind) => {
  const { finals: [r] } = simulate(p), clock = createClock({ device: 'zzzzzz', now: () => 1_900_000_000_000 }); let n = 0; const m = () => ({ id: `new-${++n}`, group: 'grupo', stamp: clock.next() });
  const op = kind === 'edit' ? (isAlive(r) ? editOp(r, c, m()) : null) : kind === 'delete' ? (isAlive(r) ? deleteOp(r, m()) : null) : isAlive(r) ? null : restoreOp(r, m());
  fc.pre(op !== null); const norm = (x) => x && { ...x, note: x.note ?? null };
  const s = applyOp(r, op), u = invert(op, s, m()); assert.deepEqual(u.clash, []); const back = applyOp(s, u.op); assert.deepEqual(norm(view(back)), norm(view(r)));
  assert.deepEqual(norm(view(applyOp(back, invert(u.op, back, m()).op))), norm(view(s)));
}), opts));

test('cadena completa: deshacer todo en orden inverso vuelve al principio', () => fc.assert(fc.property(fc.array(fc.oneof(change, fc.constant('delete')), { maxLength: 15 }), (list) => {
  const clock = createClock({ device: 'aaaaaa', now: () => 1_800_000_000_000 }); let n = 0; const m = () => ({ id: `op-${++n}`, group: 'grupo', stamp: clock.next() }), done = [];
  const start = applyOp(null, createOp('movement', 'm-01', { ...base, note: '' }, m())); let r = start;
  for (const c of list) { const op = !isAlive(r) ? restoreOp(r, m()) : c === 'delete' ? deleteOp(r, m()) : editOp(r, c, m()); if (op) { r = applyOp(r, op); done.push(op); } }
  const end = view(r), undone = []; for (const op of done.reverse()) { const u = invert(op, r, m()).op; r = applyOp(r, u); undone.push(u); } assert.deepEqual(view(r), view(start));
  for (const u of undone.reverse()) r = applyOp(r, invert(u, r, m()).op); assert.deepEqual(view(r), end);
}), opts));

test('nada se pierde en silencio: si un cambio ajeno desaparece, hay conflicto', () => fc.assert(fc.property(change, change, fc.boolean(), (a, b, first) => {
  const [x, y] = ['aaaaaa', 'bbbbbb'].map((device, i) => createClock({ device, now: () => 1_800_000_000_000 + (first ? i : -i) })); let n = 0; const m = (c) => ({ id: `op-${++n}`, group: 'grupo', stamp: c.next() });
  const r = applyOp(null, createOp('movement', 'm-01', { ...base, note: '' }, m(x))); y.observe(r.stamps.amount); const p = editOp(r, a, m(x)), q = editOp(r, b, m(y)); fc.pre(p !== null && q !== null);
  const s = applyOp(r, p), end = applyOp(s, q), c = conflictsOf(s, q).map((z) => z.field).sort();
  const lost = [...new Set([...Object.keys(p.after).filter((k) => end.fields[k] !== p.after[k]), ...Object.keys(q.after).filter((k) => end.fields[k] !== q.after[k])])].sort(); assert.deepEqual(c, lost);
}), opts));
