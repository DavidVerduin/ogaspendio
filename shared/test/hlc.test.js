import test from 'node:test';
import assert from 'node:assert/strict';
import { createClock, deviceOf, MAX_AHEAD_MS, msOf, parseStamp, stampOf } from '../src/hlc.js';

test('las marcas crecen siempre, aunque la hora retroceda', () => {
  let t = 1_800_000_000_000; const c = createClock({ device: 'aaaaaa', now: () => t }), seen = [];
  for (const d of [0, 0, 5, -10_000, 0, 20_000]) { t += d; seen.push(c.next()); }
  assert.deepEqual([...seen].sort(), seen); assert.equal(new Set(seen).size, seen.length);
  assert.equal(msOf(seen[0]), 1_800_000_000_000); assert.equal(deviceOf(seen[0]), 'aaaaaa');
});
test('tras ver una marca, lo siguiente es posterior', () => {
  const c = createClock({ device: 'aaaaaa', now: () => 1000 }), other = stampOf(5000, 7, 'zzzzzz');
  c.observe(other); assert.equal(c.next(), stampOf(5000, 8, 'aaaaaa')); c.observe(stampOf(10, 0, 'zzzzzz')); c.observe(null); c.observe(stampOf(5000, 3, 'zzzzzz')); assert.equal(c.next(), stampOf(5000, 9, 'aaaaaa'));
});
test('continúa donde se quedó y desborda el contador sin repetir', () => {
  assert.equal(createClock({ device: 'aaaaaa', now: () => 1, last: stampOf(9, 4, 'aaaaaa') }).next(), stampOf(9, 5, 'aaaaaa'));
  assert.equal(createClock({ device: 'aaaaaa', now: () => 1, last: stampOf(9, 36 ** 4 - 1, 'aaaaaa') }).next(), stampOf(10, 0, 'aaaaaa'));
});
test('rechaza marcas y dispositivos mal formados', () => {
  for (const s of [null, 3, '', 'x', stampOf(1, 1, 'A'), stampOf(1, 1, 'corto'.slice(0, 5)), `${stampOf(1, 1, 'aaaaaa')} `, ` ${stampOf(1, 1, 'aaaaaa')}`]) assert.equal(parseStamp(s), null, String(s));
  assert.deepEqual(parseStamp(stampOf(36, 35, 'abc123')), { ms: 36, n: 35, device: 'abc123' });
  assert.throws(() => createClock({ device: 'MAL' }), /Dispositivo/);
});
test('a igual hora manda el contador más alto', () => {
  const c = createClock({ device: 'aaaaaa', now: () => 1 }); c.observe(stampOf(50, 3, 'zzzzzz')); c.observe(stampOf(50, 6, 'zzzzzz')); c.observe(stampOf(49, 9, 'zzzzzz')); assert.equal(c.next(), stampOf(50, 7, 'aaaaaa'));
  assert.equal(MAX_AHEAD_MS, 300_000); for (const d of ['abc123 ', ' abc123']) assert.throws(() => createClock({ device: d }));
});
