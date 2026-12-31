import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPrivate, serverUrl } from '../src/server.js';

test('completa la dirección: sin cifrar solo en casa', () => {
  for (const [text, url, plain] of /** @type {[string, string, boolean][]} */ ([
    ['192.0.2.7', 'https://192.0.2.7', false], [' 10.0.2.2:4600 ', 'http://10.0.2.2:4600', true], ['http://10.0.2.2:4600/cuenta?x=1', 'http://10.0.2.2:4600', true], ['casa:4600', 'http://casa:4600', true], ['CASA.local', 'http://casa.local', true],
    ['casa.red.ts.net', 'https://casa.red.ts.net', false], ['casa.red.ts.net:4600', 'http://casa.red.ts.net:4600', true], ['https://10.0.2.2', 'https://10.0.2.2', false], ['gastos.example.com', 'https://gastos.example.com', false],
  ])) assert.deepEqual(serverUrl(text), { url, plain }, text);
});
test('rechaza lo que no vale, y sin cifrar fuera de casa', () => {
  for (const t of ['', '   ']) assert.throws(() => serverUrl(t), /Escribe/);
  for (const t of ['no vale', 'ftp://casa', 'javascript://casa/%0aalert(1)', 'http://yo:clave@casa', 'http://yo@casa', 'https://', '10.0.2.2:99999']) assert.throws(() => serverUrl(t), /no es válida/, t);
  for (const t of ['http://gastos.example.com', 'http://10.example.com', 'http://192.168.0.0.example.com', 'http://203.0.113.7', 'http://[2001:db8::1]']) assert.throws(() => serverUrl(t), /https/, t);
});
test('qué direcciones son de casa o de Tailscale', () => {
  for (const h of ['localhost', '127.0.0.1', '10.0.0.0', '192.168.0.0', '172.16.0.0', '172.31.0.0', '100.64.0.0', '100.127.0.0', 'x.ts.net']) assert.ok(isPrivate(h), h);
  for (const h of ['172.15.0.0', '172.32.0.0', '100.63.0.0', '100.128.0.0', '192.0.2.7', 'xts.net', 'a.b', '[::1]']) assert.ok(!isPrivate(h), h);
});
