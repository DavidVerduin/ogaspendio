import test from 'node:test';
import assert from 'node:assert/strict';
import { matcher, plain } from '../src/search.js';
test('sin tildes ni mayúsculas, y con todas las palabras', () => {
  assert.equal(plain('  Ñandú ÁÉ '), 'nandu ae'); assert.equal(matcher('   '), null); const t = ['Café con Ana', 'Restaurantes', null, undefined]; for (const [q, ok] of [['cafe', true], ['CAFÉ rest', true], ['cafe casa', false], ['ana', true]]) assert.equal(matcher(q)?.(t, 100), ok, q);
});
test('por importe', () => { for (const [q, c, ok] of [['12', 1250, true], ['12', 11200, false], ['12,5', 1250, true], ['12.50', 1250, true], ['12,', 1205, true], ['12,5', 1205, false], ['0,05', 5, true], ['1', 1250, false]]) assert.equal(matcher(q)?.(['x'], c), ok, `${q} ${c}`); assert.equal(matcher('12')?.(['piso 12'], 1), true); });
