import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import fc from 'fast-check';
import { openEngine } from '../client/engine.js';
import { addDays, shortDay } from '../src/dates.js';
import { deviceOf, RULE_DEVICE, stampOf } from '../src/hlc.js';
import { applyOp, createOp, deleteOp, editOp, isAlive, restamp, validateOp } from '../src/ops.js';
import { datesUntil, everyText, isRepeat, nextDate, pendingRepeats, repeatFields, repeatId, repeatStamp } from '../src/repeat.js';

const R = { id: 'regla-1', type: 'expense', amount: 50000, category: 'casa', account: 'caja', start: '2026-01-31', unit: 'mes', every: 1 };
const S = (/** @type {any} */ x) => ({ ...R, ...x });

test('fechas conocidas: fin de mes, bisiesto, semanas y años', () => {
  assert.deepEqual(datesUntil(R, '2026-05-01'), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']); assert.deepEqual(datesUntil(S({ start: '2027-11-30', every: 3 }), '2028-06-01'), ['2027-11-30', '2028-02-29', '2028-05-30']);
  assert.deepEqual(datesUntil(S({ start: '2028-02-29', unit: 'anio' }), '2032-12-31'), ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']); assert.deepEqual(datesUntil(S({ start: '2026-12-21', unit: 'semana', every: 2 }), '2027-01-20'), ['2026-12-21', '2027-01-04', '2027-01-18']); assert.deepEqual(datesUntil(S({ start: '2026-12-30', unit: 'dia' }), '2027-01-01'), ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.deepEqual(datesUntil(S({ start: '2027-01-01' }), '2026-12-31'), []); assert.deepEqual(datesUntil(S({ end: '2026-02-28' }), '2026-12-31'), ['2026-01-31', '2026-02-28']); assert.deepEqual(datesUntil(S({ from: '2026-03-01' }), '2026-04-01'), ['2026-03-31']);
  assert.equal(nextDate(R, '2026-01-30'), '2026-01-31'); assert.equal(nextDate(R, '2026-01-31'), '2026-02-28'); assert.equal(nextDate(S({ end: '2026-02-27' }), '2026-01-31'), null); assert.equal(nextDate(S({ from: '2026-06-15' }), '2026-01-31'), '2026-06-30'); assert.equal(nextDate(S({ start: '1970-01-01', unit: 'dia' }), '2199-01-01'), null);
  assert.equal(everyText('mes', 1), 'Cada mes'); assert.equal(everyText('anio', 2), 'Cada 2 años'); assert.equal(everyText('dia', 3), 'Cada 3 días'); assert.equal(everyText('semana', 1), 'Cada semana');
});
test('fechas cortas', () => { const n = '2026-12-26'; assert.deepEqual([n, '2026-12-27', '2026-12-30', '2027-01-09'].map((d) => shortDay(d, n)), ['hoy', 'mañana', '30 dic', '9 ene 2027']); });
test('las fechas van en orden, sin repetirse, y la siguiente es la primera que falta', () => fc.assert(fc.property(fc.integer({ min: 0, max: 3000 }), fc.constantFrom('dia', 'semana', 'mes', 'anio'), fc.integer({ min: 1, max: 5 }), fc.integer({ min: 0, max: 900 }), (a, unit, every, b) => {
  const start = addDays('2024-01-01', a), until = addDays(start, b), r = S({ start, unit, every }), l = datesUntil(r, until); assert.equal(l[0], start); assert.deepEqual([...new Set(l)].sort(), l); const n = nextDate(r, until); assert.ok(n && n > until); assert.deepEqual(datesUntil(r, n), [...l, n]);
}), { numRuns: 1000 }));

const make = (/** @type {any} */ r, /** @type {string} */ date, n = 'a') => createOp('movement', repeatId(r.id, date), repeatFields(r, date), { id: `op-${n}1`, group: `gr-${n}1`, stamp: repeatStamp(date) });
test('crearlo tarde no pisa lo corregido ni resucita lo borrado, llegue en el orden que llegue', () => {
  const now = Date.parse('2026-12-26T00:30:00Z'), one = make(R, '2026-12-26'), two = make(S({ amount: 7, note: 'z' }), '2026-12-26', 'b'), r = applyOp(null, one), m = (/** @type {string} */ id) => ({ id, group: 'gr-9', stamp: stampOf(now, 0, 'aaaaaa') });
  assert.equal(validateOp(one), null); assert.ok(isRepeat(one)); const edit = editOp(r, { amount: 1 }, m('op-e')), del = deleteOp(r, m('op-d'));
  for (const list of [[one, two, edit], [two, edit, one], [edit, one, two]]) { const x = list.reduce((a, o) => applyOp(a, /** @type {any} */ (o)), /** @type {any} */ (null)); assert.equal(x.fields.amount, 1); }
  for (const list of [[one, two, del], [two, del, one], [del, one, two]]) assert.equal(isAlive(list.reduce((a, o) => applyOp(a, o), /** @type {any} */ (null))), false);
  assert.deepEqual(applyOp(applyOp(null, one), two), applyOp(applyOp(null, two), one), 'con valores distintos y la misma marca, todos eligen lo mismo');
  assert.ok(!isRepeat({ ...one, entityId: 'otro-1' })); assert.ok(!isRepeat({ ...one, stamp: stampOf(now, 0, RULE_DEVICE) })); assert.ok(!isRepeat(/** @type {any} */ (edit))); assert.ok(!isRepeat({ ...one, after: { ...one.after, rule: null } }));
  const [k, e] = restamp([one, /** @type {any} */ (edit)], () => stampOf(5, 0, 'aaaaaa')); assert.equal(k.stamp, one.stamp); assert.notEqual(e.stamp, /** @type {any} */ (edit).stamp); assert.equal(e.base.amount, one.stamp);
});
test('lo pendiente no incluye lo que ya existió ni las reglas en pausa', () => { const l = [S({ start: '2026-12-01', unit: 'semana' }), S({ id: 'regla-2', start: '2026-12-01', paused: true })]; assert.deepEqual(pendingRepeats(l, '2026-12-16', (id) => id === 'rec-regla-1-2026-12-08').map((x) => x.date), ['2026-12-01', '2026-12-15']); });

const open = (idb = new IDBFactory(), now = () => Date.parse('2026-12-26T12:00:00Z')) => openEngine({ name: 'x', idb, now });
const rule = (f = {}) => { const { id, ...x } = S({ start: '2026-12-01', unit: 'semana', ...f }); return { do: /** @type {const} */ ('create'), entity: 'rule', id, fields: x }; };
test('el motor apunta lo que toca una sola vez y no estorba a «Deshacer»', async () => {
  const e = await open(); assert.equal(await e.repeat('2026-12-26'), null); await e.run([rule()]); const mine = await e.run([{ do: 'create', entity: 'movement', id: 'mov-1', fields: { type: 'expense', amount: 5, date: '2026-12-26', account: 'caja' } }]); await e.undo(); assert.ok(e.canRedo);
  const got = await Promise.all([e.repeat('2026-12-26'), e.repeat('2026-12-26')]); assert.equal(got.filter(Boolean).length, 1, 'dos veces a la vez, un solo grupo'); assert.deepEqual(e.all('movement').map((m) => m.date).sort(), ['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22']); assert.ok(e.canRedo, 'lo rehacible sigue ahí'); await e.redo(); assert.ok(e.get('mov-1')); assert.ok(mine);
  const id = repeatId(R.id, '2026-12-08'); await e.run([{ do: 'delete', id }]); assert.equal(await e.repeat('2026-12-26'), null, 'lo borrado no vuelve'); assert.equal(e.get(id), null); assert.equal((await e.repeat('2026-12-29'))?.created.length, 0); assert.equal(e.all('movement').length, 5);
  await e.run([{ do: 'edit', id: R.id, changes: { paused: true } }]); assert.equal(await e.repeat('2027-03-01'), null); assert.equal(await e.run([{ do: 'repeat', rule: R.id, date: '2027-01-05' }, { do: 'repeat', rule: 'nada', date: '2027-01-05' }]), null);
});
test('el reloj no retrocede tras apuntar recurrentes', async () => {
  let t = Date.parse('2026-12-26T12:00:00Z'); const e = await open(undefined, () => t); await e.run([rule()]); const before = (await e.history(1))[0].stamp; await e.repeat('2026-12-26'); t -= 3600_000; await e.run([{ do: 'edit', id: R.id, changes: { amount: 9 } }]); const edit = (await e.history(1))[0]; assert.equal(edit.op.kind, 'edit'); assert.ok(edit.stamp > before); assert.equal(e.get(R.id).amount, 9);
});
test('crear la regla con fechas pasadas es un solo cambio, también en el histórico', async () => {
  const e = await open(), r = rule(); await e.run([r, ...pendingRepeats([{ id: r.id, ...r.fields }], '2026-12-26', () => false)]); for (let i = 0; i < 3; i++) await e.run([{ do: 'edit', id: R.id, changes: { amount: 100 + i } }]);
  const g = (await e.groups(4)).at(-1); assert.equal(g?.count, 5, 'no se parte aunque sus marcas sean antiguas'); assert.equal(g?.ops[0].entity, 'rule'); assert.equal(deviceOf(g?.ops[1].stamp ?? ''), RULE_DEVICE);
  for (let i = 0; i < 4; i++) await e.undo(); assert.deepEqual(e.all('movement'), []); assert.equal(e.get(R.id), null);
});
test('«desde» y «hasta» incluyen su día', () => {
  assert.deepEqual(datesUntil(S({ end: '2026-12-31' }), '2026-03-01'), ['2026-01-31', '2026-02-28'], 'no se adelanta a hoy'); assert.deepEqual(datesUntil(S({ from: '2026-03-31' }), '2026-04-01'), ['2026-03-31']);
  assert.equal(nextDate(S({ end: '2026-02-28' }), '2026-01-31'), '2026-02-28'); assert.equal(nextDate(S({ end: '2026-02-28' }), '2026-02-28'), null); assert.equal(nextDate(S({ from: '2026-03-31' }), '2026-01-31'), '2026-03-31');
});
test('solo se reconoce como recurrente la creación exacta de un movimiento', () => {
  const one = make(R, '2026-12-26'); for (const x of [{ kind: 'edit' }, { kind: 'restore' }, { entity: 'rule' }, { entity: 'category' }]) assert.ok(!isRepeat(/** @type {any} */ ({ ...one, ...x })), JSON.stringify(x)); assert.equal(repeatFields(S({ category: undefined }), '2026-12-26').category, null); assert.equal(repeatFields(R, '2026-12-26').category, 'casa');
});
