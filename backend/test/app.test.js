import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { start } from './helpers.js';
import { openDb } from '../src/db.js';
import { num, oneOf, text } from '../src/lib/util.js';

test('salud, cabeceras y errores', async (t) => {
  const s = await start(t), c = await s.user('oga');
  const h = await c.get('/api/health'); assert.equal(h.body.status, 'ok');
  assert.match(h.headers.get('content-security-policy'), /default-src 'self'/); assert.equal(h.headers.get('cache-control'), 'no-store'); assert.equal(h.headers.get('x-powered-by'), null);
  assert.equal((await c.get('/api/nada')).status, 404);
  assert.deepEqual((await c.post('/api/auth/login', '{mal')).body, { error: 'JSON inválido' });
  assert.equal((await c.post('/api/auth/login', { x: 'a'.repeat(300_000) })).status, 413);
});

test('rechaza cambios lanzados desde otra web', async (t) => {
  const s = await start(t), c = await s.user('oga');
  for (const o of ['https://mala.example', 'null', 'nada']) assert.equal((await c.patch('/api/auth/me', {}, { origin: o })).status, 403);
  assert.equal((await c.patch('/api/auth/me', {}, { origin: s.base })).status, 200);
});

test('un fallo interno no enseña detalles', async (t) => {
  const s = await start(t), c = await s.user('oga'); s.db.raw.exec('ALTER TABLE settings RENAME TO otra');
  const r = await c.get('/api/auth/session'); assert.equal(r.status, 500); assert.deepEqual(r.body, { error: 'Error interno' }); assert.equal(s.errors.length, 1);
});

test('sirve la aplicación y sus rutas, con caché solo para ficheros con hash', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-')); t.after(() => fs.rmSync(dir, { recursive: true }));
  fs.writeFileSync(path.join(dir, 'index.html'), 'APP'); fs.writeFileSync(path.join(dir, 'main-ABCDEFGH.js'), '1');
  const s = await start(t, { STATIC_DIR: dir }), c = s.client();
  assert.equal((await c.get('/lista')).raw, 'APP'); assert.equal((await c.get('/')).headers.get('cache-control'), 'no-cache');
  assert.match((await c.get('/main-ABCDEFGH.js')).headers.get('cache-control'), /immutable/); assert.equal((await c.get('/otro.js')).status, 404);
});

test('migraciones: copia previa, sin perder datos, y deshacer si una falla', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-')); t.after(() => fs.rmSync(dir, { recursive: true }));
  const m = path.join(dir, 'm'), file = path.join(dir, 'd', 'x.db'), o = { migrations: m, backups: 2 }, bk = path.join(dir, 'd', 'backups'); fs.mkdirSync(m);
  const add = (n, sql) => fs.writeFileSync(path.join(m, n), sql);
  add('001_a.sql', "CREATE TABLE a(x); INSERT INTO a VALUES (1);"); openDb(file, o).close(); assert.ok(!fs.existsSync(bk), 'base nueva: no hay nada que copiar');
  openDb(file, o).close(); assert.ok(!fs.existsSync(bk), 'sin migraciones pendientes no se copia');
  for (const n of [2, 3, 4]) { add(`00${n}_b.sql`, `ALTER TABLE a ADD COLUMN c${n};`); openDb(file, o).close(); }
  assert.equal(fs.readdirSync(bk).length, 2, 'solo quedan las más recientes');
  const old = openDb(path.join(bk, fs.readdirSync(bk).sort()[1]), { migrations: fs.mkdtempSync(path.join(dir, 'v')) });
  assert.deepEqual({ ...old.get('SELECT * FROM a') }, { x: 1, c2: null, c3: null }); old.close();
  add('005_mal.sql', 'ALTER TABLE a ADD COLUMN c5; ESTO NO ES SQL;'); assert.throws(() => openDb(file, o));
  fs.rmSync(path.join(m, '005_mal.sql')); const db = openDb(file, o); assert.ok(!('c5' in db.get('SELECT * FROM a'))); db.close();
});

test('validadores', () => {
  assert.equal(text(undefined, 'x', { def: 'd' }), 'd'); assert.throws(() => text(3, 'x')); assert.throws(() => text('  ', 'x', { min: 1 }), /vacío/); assert.throws(() => text('abc', 'x', { max: 2 }));
  assert.equal(num(undefined, 'x', { def: 2 }), 2); assert.equal(num(2.4, 'x', { integer: true }), 2); assert.throws(() => num('2', 'x')); assert.throws(() => num(9, 'x', { max: 3 }));
  assert.equal(oneOf(undefined, 'x', ['a'], 'a'), 'a'); assert.throws(() => oneOf('b', 'x', ['a']));
});
