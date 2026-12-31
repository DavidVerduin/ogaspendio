import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createSuggester, pilesOf, retag, shareOf, wordsOf } from '../src/suggest.js';

let n = 0;
const m = (note, tags = [], x = {}) => ({ id: `mov-${++n}`, type: 'expense', amount: 100, date: '2026-12-01', note, tags, ...x });
test('palabras de una nota: sin tildes, números ni signos', () => { assert.deepEqual(wordsOf('Pago en MERCADONA, 0412 (Málaga)'), ['pago', 'mercadona', 'malaga']); assert.deepEqual(wordsOf('a 12'), []); assert.deepEqual(wordsOf(null), []); });
test('junta lo que tiene la misma nota; sin nota, uno a uno', () => {
  const a = m('Tienda 01'), b = m('TIENDA 02', [], { date: '2026-12-05', amount: 50 }), c = m('', [], { date: '2026-12-03' }), d = m('', [], { date: '2026-12-02' }), e = m('tienda', [], { type: 'income', date: '2026-11-01' }), p = pilesOf([a, b, c, d, e]);
  assert.deepEqual(p.map((x) => [x.note, x.type, x.amount, x.moves.map((y) => y.id)]), [['TIENDA 02', 'expense', 150, [b.id, a.id]], ['', 'expense', 100, [c.id]], ['', 'expense', 100, [d.id]], ['tienda', 'income', 100, [e.id]]]);
  assert.deepEqual(pilesOf([a, b, e], new Set([p[0].key])).map((x) => x.moves.map((y) => y.id)), [[b.id], [a.id], [e.id]], 'también se pueden separar'); assert.deepEqual(pilesOf([]), []);
});
test('propone primero lo de la misma nota, luego lo parecido y luego lo más usado', () => {
  const s = createSuggester([m('Tienda Sol 1', ['compra']), m('Tienda Sol 2', ['compra']), m('Tienda Sol 3', ['ocio']), m('Tienda Luna', ['ropa']), m('Bar Luna', ['bar', 'ocio']), ...Array.from({ length: 9 }, () => m('', ['casa'])), m('Tienda Sol', ['nomina'], { type: 'income' }), m('Tienda Sol')]);
  assert.deepEqual(s('expense', 'TIENDA SOL 99'), ['compra', 'ocio', 'ropa', 'casa']); assert.deepEqual(s('expense', 'Bar Mar', 2), ['ocio', 'bar'], 'a igual parecido, el más usado'); assert.equal(s('expense', '')[0], 'casa'); assert.equal(s('expense', 'desconocido')[0], 'casa'); assert.deepEqual(s('income', 'Tienda Sol'), ['nomina']); assert.deepEqual(createSuggester([])('expense', 'x'), []);
});
test('poner y quitar a varios: conserva los demás y no toca lo que ya está', () => {
  const l = [m('', ['a', 'b']), m('', ['b']), m('')]; assert.deepEqual(['a', 'b', 'z'].map((t) => shareOf(l.slice(0, 2), t)), ['some', 'all', 'none']); assert.deepEqual(retag(l, ['c'], ['b']).map((c) => c.changes.tags), [['a', 'c'], ['c'], ['c']]); assert.deepEqual(retag(l, ['b'], []).map((c) => c.id), [l[2].id]); assert.deepEqual(retag(l, [], []), []);
  const t = fc.uniqueArray(fc.constantFrom('a', 'b', 'c', 'd')); fc.assert(fc.property(fc.array(t), t, t, (all, add, del) => { const list = all.map((tags) => m('', tags)), gone = del.filter((x) => !add.includes(x)), by = new Map(retag(list, add, gone).map((c) => [c.id, c.changes.tags])); for (const x of list) { const now = by.get(x.id) ?? x.tags; assert.equal(new Set(now).size, now.length); for (const k of add) assert.ok(now.includes(k)); for (const k of gone) assert.ok(!now.includes(k)); for (const k of x.tags) if (!gone.includes(k)) assert.ok(now.includes(k)); } }));
});
