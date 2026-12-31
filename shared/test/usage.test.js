import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsageQueue } from '../client/usage-queue.js';
import { createAttempt, MAX_MS, MAX_STEPS, tapsOf, validAfter, validAttempt } from '../src/usage.js';

const HEAD = { id: 'intento-0001', day: '2026-12-26', mode: 'create', type: 'expense', origin: 'inicio', device: 'movil', online: true, version: '2026.12.26' };
const attempt = (extra = {}) => { const c = { t: 1000 }, a = createAttempt({ ...HEAD, ...extra }, () => c.t); return { a, c }; };
const OK = { ...HEAD, ms: 10, result: 'saved', steps: [{ c: 'cifra', a: 'tap', t: 5, n: 2 }] };

test('un recorrido produce exactamente sus pasos, tiempos y toques', () => {
  const { a, c } = attempt(); c.t += 500; a.tap('cifra'); c.t += 100; a.tap('cifra'); c.t += 400; a.field('nota'); c.t += 50; a.field('nota'); a.field('nota', true); a.setType('income'); c.t += 200; a.tap('categoria');
  const r = a.end('saved'); assert.deepEqual(r, { ...HEAD, type: 'income', ms: 1250, result: 'saved', steps: [{ c: 'cifra', a: 'tap', t: 500, n: 2 }, { c: 'nota', a: 'fill', t: 1000, n: 1 }, { c: 'nota', a: 'fix', t: 1050, n: 1 }, { c: 'nota', a: 'clear', t: 1050, n: 1 }, { c: 'categoria', a: 'tap', t: 1250, n: 1 }] });
  assert.ok(validAttempt(r)); assert.equal(tapsOf(r), 7); assert.equal(tapsOf({ ...OK, origin: 'directo' }), 2);
});
test('el tiempo en segundo plano no cuenta', () => {
  const { a, c } = attempt(); c.t += 100; a.pause(); a.pause(); c.t += 60_000; assert.equal(a.end('x').ms, 100); a.resume(); a.resume(); c.t += 30; a.tap('cifra'); assert.equal(a.end('saved').ms, 130); assert.equal(a.end('saved').steps[0].t, 130);
  c.t = 0; assert.equal(a.end('saved').ms, 0, 'un reloj que retrocede no da tiempos negativos'); c.t = MAX_MS * 3; assert.equal(a.end('saved').ms, MAX_MS);
});
test('al modificar, el primer cambio ya es una corrección', () => { const { a } = attempt({ mode: 'edit' }); a.field('fecha'); assert.equal(a.end('saved').steps[0].a, 'fix'); });
test('los pasos tienen límite', () => { const { a } = attempt(); for (let i = 0; i < 200; i++) a.tap(i % 2 ? 'cifra' : 'borrar'); const r = a.end('saved'); assert.equal(r.steps.length, MAX_STEPS); assert.ok(validAttempt(r)); const b = attempt().a; for (let i = 0; i < 1100; i++) b.tap('cifra'); assert.equal(b.end('saved').steps[0].n, 1000); });
test('solo se acepta la lista cerrada: importes, notas y nombres se rechazan', () => {
  assert.ok(validAttempt(OK)); assert.ok(validAfter({ id: OK.id, after: 'undone' }));
  for (const bad of [null, [], 'x', { ...OK, amount: 1200 }, { ...OK, note: 'pan' }, { ...OK, id: 'x' }, { ...OK, id: 1 }, { ...OK, day: 'ayer' }, { ...OK, mode: 'x' }, { ...OK, type: 'x' }, { ...OK, origin: '/movimiento/123' }, { ...OK, device: 'iPhone de Ana' }, { ...OK, online: 1 }, { ...OK, version: 'pan y leche' }, { ...OK, version: 1 }, { ...OK, ms: -1 }, { ...OK, ms: 1.5 }, { ...OK, result: 'x' }, { ...OK, steps: 'x' }, { ...OK, steps: [null] },
    { ...OK, steps: Array(MAX_STEPS + 1).fill(OK.steps[0]) }, ...[{ v: '12,50' }, { c: 'Supermercado' }, { a: 'pan' }, { t: -1 }, { n: 0 }].map((x) => ({ ...OK, steps: [{ ...OK.steps[0], ...x }] })), (({ ms, ...x }) => x)(OK), (({ ms, ...x }) => ({ ...x, note: 1 }))(OK)]) assert.ok(!validAttempt(bad), JSON.stringify(bad));
  for (const bad of [null, { id: OK.id }, { id: OK.id, after: 'x' }, { id: 'x', after: 'undone' }, { id: 5, after: 'undone' }, { id: OK.id, after: 'undone', note: 'x' }]) assert.ok(!validAfter(bad));
});

class Store { m = new Map(); get length() { return this.m.size; } key(i) { return [...this.m.keys()][i] ?? null; } getItem(k) { return this.m.get(k) ?? null; } setItem(k, v) { this.m.set(k, v); } removeItem(k) { this.m.delete(k); } }
const at = (i) => ({ ...OK, id: `intento-${String(i).padStart(4, '0')}` });
test('cola: por lotes y en orden, y si no hay red se queda', async () => {
  const storage = new Store(), sent = []; let up = false; const q = createUsageQueue({ storage, prefix: 'u', batch: 2, now: () => 5, send: async (l) => { if (up) sent.push(l.map((x) => x.id)); return up; } });
  for (let i = 1; i <= 5; i++) q.push(at(i)); await q.flush(); assert.equal(q.size, 5); up = true; await Promise.all([q.flush(), q.flush()]); assert.equal(q.size, 0); assert.deepEqual(sent, [[at(1).id, at(2).id], [at(3).id, at(4).id], [at(5).id]]);
});
test('cola: llena descarta lo más antiguo, y lo ilegible no la atasca', async () => {
  const storage = new Store(), sent = []; let t = 0; const q = createUsageQueue({ storage, prefix: 'u', max: 3, now: () => t++, send: async (l) => { sent.push(...l); return true; } });
  for (let i = 1; i <= 5; i++) q.push(at(i)); storage.setItem('u.listo.0', '{roto'); storage.setItem('otra', 'x'); await q.flush(); assert.deepEqual(sent.map((x) => x.id), [3, 4, 5].map((i) => at(i).id)); assert.equal(storage.length, 1);
});
test('cola: lo que quedó a medias cuenta como abandonado, pero no lo que está en curso', async () => {
  const storage = new Store(), sent = []; let t = 0; const q = createUsageQueue({ storage, prefix: 'u', now: () => t, send: async (l) => { sent.push(...l); return true; } });
  q.keep(at(1)); q.keep(at(2)); q.push(at(2)); storage.setItem('u.borrador.x', '{roto'); q.collect(); assert.equal(q.size, 1); t = 31 * 60_000; q.keep(at(3)); q.collect(); await q.flush(); assert.deepEqual(sent.map((x) => [x.id, x.result]), [[at(2).id, 'saved'], [at(1).id, 'abandoned']]); const left = storage.length; q.keep(at(5)); assert.equal(storage.length, left + 1); q.forget(at(5).id); assert.equal(storage.length, left); q.push(at(4)); q.clear(); assert.equal(storage.length, 0);
});
test('cola: ningún fallo del almacenamiento ni de la red llega a quien apunta', async () => {
  const boom = () => { throw new Error('lleno'); }; const q = createUsageQueue({ storage: { get length() { return boom(); }, key: boom, getItem: boom, setItem: boom, removeItem: boom }, prefix: 'u', send: boom }); q.keep(at(1)); q.push(at(1)); q.collect(); await q.flush(); q.clear(); assert.equal(q.size, 0);
  const s = new Store(), k = createUsageQueue({ storage: s, prefix: 'u', send: boom }); k.push(at(1)); await k.flush(); assert.equal(k.size, 1); s.removeItem = boom; let n = 0; const z = createUsageQueue({ storage: s, prefix: 'u', send: async () => { n++; return true; } }); await z.flush(); assert.equal(n, 1);
});
