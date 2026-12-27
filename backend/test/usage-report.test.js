import test from 'node:test';
import assert from 'node:assert/strict';
import { pathOf, percentile, report, stagesOf } from '../src/usage-report.js';
import { start } from './helpers.js';

const s = (...l) => l.map((x) => { const [c, a = 'tap', n = 1] = x.split(':'); return { c, a, t: 0, n: Number(n) }; });
const R = (id, ms, taps, steps, x = {}) => ({ user_id: 'u1', id, day: '2026-12-26', mode: 'create', type: 'expense', origin: 'inicio', device: 'movil', online: 1, version: '2026.12.20', ms, taps, result: 'saved', after: null, steps: JSON.stringify(steps), ...x });
const quick = s('cifra:tap:2', 'categoria:fill');
// Diez intentos escogidos para calcular el resultado a mano: siete guardados (1, 2, 3, 4, 5, 6 y 20 s) y tres que no.
const ROWS = [
  R('a', 1000, 3, quick), R('b', 2000, 3, quick), R('c', 3000, 4, quick, { after: 'undone' }), R('d', 4000, 5, s('cifra', 'calculo', 'cifra', 'categoria:fill'), { version: '2026.12.26' }),
  R('e', 5000, 6, s('cifra', 'nota:fill', 'categoria:fill'), { device: 'ordenador', origin: 'atajo' }), R('f', 6000, 7, s('cifra', 'nota:fill', 'nota:fix', 'categoria:fill'), { user_id: 'u2', after: 'corrected' }), R('g', 20000, 9, s('cifra', 'categoria:fill', 'cuenta:fill', 'guardar'), { device: 'ordenador' }),
  R('h', 900, 1, [], { result: 'cancelled' }), R('i', 7000, 3, s('cifra', 'nota:fill'), { result: 'abandoned' }), R('j', 800, 1, s('cifra', 'borrar'), { result: 'cancelled', device: 'ordenador' }),
];

test('percentiles y recorridos', () => { assert.equal(percentile([], 50), null); assert.equal(percentile([5], 90), 5); assert.equal(percentile([4, 1, 3, 2], 50), 2); assert.equal(percentile([4, 1, 3, 2], 90), 4); assert.equal(percentile([1, 2, 3], 0), 1); assert.deepEqual(pathOf(s('cifra', 'calculo', 'borrar', 'nota:fill', 'nota:fix', 'cifra')), ['importe', 'nota', 'importe']); });
test('el resumen coincide con el calculado a mano', () => {
  const r = report(ROWS); assert.deepEqual([r.n, r.saved, r.savedPct, r.median, r.p90, r.taps, r.stages, r.people], [10, 7, 70, 4000, 20000, 5, 3, 2]); // pasos de lo guardado: 3, 3, 3, 3, 4, 4 y 5
  assert.deepEqual(r.results, [{ name: 'saved', n: 7, pct: 70 }, { name: 'cancelled', n: 2, pct: 20 }, { name: 'abandoned', n: 1, pct: 10 }, { name: 'deleted', n: 0, pct: 0 }]); assert.deepEqual(r.after, [{ name: 'undone', n: 1, pct: 14.3 }, { name: 'corrected', n: 1, pct: 14.3 }]);
  assert.deepEqual(r.devices, [{ name: 'movil', n: 7, saved: 5, savedPct: 71.4, median: 3000, p90: 6000, taps: 4 }, { name: 'ordenador', n: 3, saved: 2, savedPct: 66.7, median: 5000, p90: 20000, taps: 6 }]); assert.deepEqual(r.versions.map((x) => [x.name, x.n, x.median]), [['2026.12.26', 1, 4000], ['2026.12.20', 9, 3000]]); assert.deepEqual(r.origins.map((x) => [x.name, x.n]), [['inicio', 9], ['atajo', 1]]);
  assert.deepEqual(r.paths, [{ path: ['importe', 'categoria'], n: 4, pct: 57.1, median: 2000 }, { path: ['importe', 'nota', 'categoria'], n: 2, pct: 28.6, median: 5000 }, { path: ['importe', 'categoria', 'cuenta', 'guardar'], n: 1, pct: 14.3, median: 20000 }]);
  assert.deepEqual(r.fields, [{ name: 'nota', used: 2, pct: 28.6, fixed: 1 }, { name: 'fecha', used: 0, pct: 0, fixed: 0 }, { name: 'cuenta', used: 1, pct: 14.3, fixed: 0 }, { name: 'destino', used: 0, pct: 0, fixed: 0 }, { name: 'categoria', used: 7, pct: 100, fixed: 0 }]); assert.deepEqual(r.exits, [{ name: 'importe', n: 1, pct: 33.3 }, { name: 'nada', n: 1, pct: 33.3 }, { name: 'nota', n: 1, pct: 33.3 }]);
});
test('pasos: abrir desde un enlace no cuenta, y las cifras del importe son uno', () => { assert.equal(stagesOf(R('x', 1, 1, quick)), 3); assert.equal(stagesOf(R('x', 1, 1, quick, { origin: 'directo' })), 2); assert.equal(stagesOf(R('x', 1, 1, [])), 1); });
test('sin datos no falla', () => { const r = report([]); assert.deepEqual([r.n, r.median, r.stages, r.savedPct, r.paths, r.exits], [0, null, null, 0, [], []]); });
test('solo para el administrador, y con filtros', async (t) => {
  const srv = await start(t), admin = await srv.admin(), c = await srv.user('ana'), day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), item = (r, n) => { const { user_id, after, taps, online, steps, id, ...x } = r; return { ...x, id: `intento-${id}`, day: day(n), online: true, steps: JSON.parse(steps) }; };
  await c.post('/api/usage', { items: ROWS.map((r, i) => item(r, i < 5 ? 1 : 20)) }); await c.post('/api/usage', { items: [item({ ...ROWS[0], id: 'edit', mode: 'edit' }, 1)] }); assert.equal((await c.get('/api/admin/usage')).status, 403); assert.equal((await srv.client().get('/api/admin/usage')).status, 401);
  const get = async (q) => (await admin.get(`/api/admin/usage${q}`)).body; assert.equal((await get('')).n, 10); assert.equal((await get('?days=7')).n, 5); assert.equal((await get('?mode=edit')).n, 1); assert.equal((await get('?device=ordenador')).n, 3); assert.equal((await get('?days=7&device=ordenador')).n, 1); assert.ok(!JSON.stringify(await get('')).includes(c.user?.id ?? 'intento-')); for (const q of ['?days=0', '?days=x', '?mode=x', '?device=x', '?days=999']) assert.equal((await admin.get(`/api/admin/usage${q}`)).status, 400, q);
});
