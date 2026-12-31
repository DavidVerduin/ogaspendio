import test from 'node:test';
import assert from 'node:assert/strict';
import { isDate, MAX_AMOUNT, MAX_TAGS, SCHEMA } from '../src/schema.js';

test('fechas: solo días que existen', () => {
  for (const d of ['2026-12-26', '2024-02-29', '1970-01-01', '2199-12-31']) assert.ok(isDate(d), d);
  for (const d of ['2026-02-29', '2026-13-01', '2026-1-1', '26-12-2026', '', null, 20261226, '2026-12-26T00:00', 'x2026-12-26', '1969-12-31', '2200-01-01', '2026-00-10']) assert.ok(!isDate(d), String(d));
});
const cases = {
  movement: { type: [['expense', 'income', 'transfer'], ['gasto', null]], amount: [[1, MAX_AMOUNT], [0, -1, 1.5, '3', NaN, MAX_AMOUNT + 1]], at: [[0], [-1]], tags: [[[], ['abcd'], ['abcd', 'efgh'], Array.from({ length: MAX_TAGS }, (_, i) => `tag-${i}`)], [null, 'abcd', ['a'], [null], ['abcd', 'abcd'], Array.from({ length: MAX_TAGS + 1 }, (_, i) => `tag-${i}`)]], account: [['abcd'], [null]], note: [['', 'x'.repeat(300)], ['x'.repeat(301), 3]] },
  tag: { name: [['Ocio', 'x'.repeat(40)], ['', '   ', 'x'.repeat(41)]], kind: [['expense', 'income'], ['transfer']], icon: [['shopping-cart'], ['A', '', '<svg>', 'x'.repeat(41)]], color: [['#12abef'], ['#12ABEF', '#fff', 'red', '#12abef0', 7]], order: [[0, 1e6], [-1, 1e6 + 1]], archived: [[true, false], [0, 'true']] },
  rule: { type: [['expense', 'income', 'transfer'], ['x']], amount: [[1], [0]], every: [[1, 99], [0, 100, 1.5]], unit: [['dia', 'semana', 'mes', 'anio'], ['day', null]], start: [['2026-12-26'], [null, 'x']], from: [[null, '2026-12-26'], ['x']], end: [[null, '2026-12-26'], ['x']], paused: [[true, false], [1]], note: [['', 'x'.repeat(300)], ['x'.repeat(301)]] },
  budget: { tag: [['abcd'], [null, 'a']], amount: [[1, MAX_AMOUNT], [0, -5, null, 1.5]] },
  prefs: { theme: [['auto', 'x'.repeat(20)], ['', 'x'.repeat(21)]], usage: [[true, false], [1]], tutorial: [[true, false], ['sí', 1]], tours: [[[], ['inicio', 'apuntar']], [null, 'inicio', ['Inicio'], ['a', 'a'], [1], Array.from({ length: 51 }, (_, i) => 'a'.repeat(1 + (i % 26)) + 'b'.repeat(i % 3))]], ogaAccount: [['cuenta-1'], [null, 'a b']], ogaSince: [['2026-12-01'], ['hoy', null]], ogaOff: [[[], ['grupo-1', 'grupo-2']], [null, 'grupo-1', ['a/b'], ['g', 'g'], Array.from({ length: 201 }, (_, i) => `g${i}`)]] },
  account: { initial: [[-MAX_AMOUNT, 0, MAX_AMOUNT], [1.5, MAX_AMOUNT + 1, -MAX_AMOUNT - 1]] },
};
for (const [e, fields] of Object.entries(cases)) for (const [f, [good, bad]] of Object.entries(fields)) test(`${e}.${f}`, () => {
  for (const v of good) assert.ok(SCHEMA[e].fields[f](v), `debe admitir ${v}`); for (const v of bad) assert.ok(!SCHEMA[e].fields[f](v), `debe rechazar ${v}`);
});
test('lo obligatorio y las referencias son campos que existen', () => {
  for (const s of Object.values(SCHEMA)) { for (const k of [...s.required, ...Object.keys(s.refs)]) assert.ok(s.fields[k], k); for (const e of Object.values(s.refs)) assert.ok(SCHEMA[e]); }
});
test('contrato de cada tipo de dato', () => {
  assert.deepEqual(SCHEMA.movement.refs, { tags: 'tag', account: 'account', toAccount: 'account', rule: 'rule' }); assert.deepEqual([SCHEMA.budget.required, SCHEMA.budget.refs], [['tag', 'amount'], { tag: 'tag' }]); assert.deepEqual(SCHEMA.rule.refs, { tags: 'tag', account: 'account', toAccount: 'account' }); assert.deepEqual(SCHEMA.rule.required, ['type', 'amount', 'account', 'start', 'unit', 'every']);
  assert.deepEqual(Object.fromEntries(['movement', 'tag', 'account'].map((k) => [k, SCHEMA[k].required])), { movement: ['type', 'amount', 'date', 'account'], tag: ['name', 'kind', 'icon', 'color'], account: ['name', 'icon', 'color'] });
  for (const d of ['x#12abef', '#12abefx']) assert.ok(!SCHEMA.tag.fields.color(d)); assert.ok(!SCHEMA.tag.fields.icon(null)); assert.ok(!isDate('2026-12-26x'));
});
