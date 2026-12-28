import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { start } from './helpers.js';
import { ensureAdmin } from '../src/auth.js';
import { openDb } from '../src/db.js';

test('registro, sesión, salida y entrada', async (t) => {
  const s = await start(t), c = await s.user('Oga', { displayName: 'Ogavirt' });
  assert.deepEqual({ ...c.user, id: 0 }, { id: 0, username: 'oga', displayName: 'Ogavirt', role: 'user' });
  assert.match(c.setCookie, /HttpOnly; SameSite=Strict/); assert.doesNotMatch(c.setCookie, /Secure/);
  assert.equal((await c.get('/api/auth/session')).body.user.username, 'oga');
  const old = c.cookie; await c.post('/api/auth/logout');
  assert.equal((await c.get('/api/auth/session')).body.user, null);
  c.cookie = old; assert.equal((await c.get('/api/auth/session')).body.user, null, 'la sesión cerrada no revive');
  assert.equal((await c.post('/api/auth/login', { username: 'OGA', password: 'password-1' })).status, 200);
  assert.equal((await c.post('/api/auth/login', { username: 'oga', password: 'mala' })).status, 401);
  assert.equal((await c.post('/api/auth/login', {})).status, 401);
  assert.doesNotMatch(JSON.stringify(s.db.all('SELECT * FROM users')), /password-1/);
});

test('el registro valida los datos y se puede cerrar', async (t) => {
  const s = await start(t), c = s.client(); await s.user('oga');
  for (const [b, code] of [[{ username: 'ab', password: 'password-1' }, 400], [{ username: 'con espacio', password: 'password-1' }, 400], [{ username: 'nuevo', password: 'corta' }, 400], [{ username: 'nuevo', password: 'x'.repeat(201) }, 400], [{ username: 'OGA', password: 'password-1' }, 409], [{}, 400]])
    assert.equal((await c.post('/api/auth/register', b)).status, code, JSON.stringify(b).slice(0, 60));
  const a = await s.admin();
  assert.equal((await a.patch('/api/admin/settings', { registrationOpen: 'no' })).status, 400);
  assert.equal((await a.patch('/api/admin/settings', { registrationOpen: false })).status, 200);
  assert.equal((await c.post('/api/auth/register', { username: 'nuevo', password: 'password-1' })).status, 403);
  assert.equal((await c.get('/api/auth/session')).body.registrationOpen, false);
});

test('límite de intentos, que no se salta falsificando la IP desde fuera', async (t) => {
  const s = await start(t, { LOGIN_MAX_ATTEMPTS: '3', TRUST_PROXY: '10.0.0.0/8' }), c = s.client(); await s.user('oga');
  const go = (i, p = 'mala') => c.post('/api/auth/login', { username: 'oga', password: p }, { 'x-forwarded-for': `1.2.3.${i}` });
  for (let i = 0; i < 3; i++) assert.equal((await go(i)).status, 401);
  assert.equal((await go(9, 'password-1')).status, 429);
});

test('detrás del proxy: cookie segura y límite por IP real', async (t) => {
  const s = await start(t, { LOGIN_MAX_ATTEMPTS: '2', TRUST_PROXY: '127.0.0.1/8' }), c = s.client(); await s.user('oga');
  const h = (ip) => ({ 'x-forwarded-for': ip, 'x-forwarded-proto': 'https' });
  for (let i = 0; i < 2; i++) await c.post('/api/auth/login', { username: 'oga', password: 'mala' }, h('1.1.1.1'));
  assert.equal((await c.post('/api/auth/login', { username: 'oga', password: 'password-1' }, h('1.1.1.1'))).status, 429);
  assert.equal((await c.post('/api/auth/login', { username: 'oga', password: 'password-1' }, h('2.2.2.2'))).status, 200);
  assert.match(c.setCookie, /; Secure/);
});

test('la sesión se alarga con el uso y caduca sin él', async (t) => {
  const s = await start(t), c = await s.user('oga');
  await c.get('/api/auth/session'); assert.equal(c.setCookie, '', 'recién creada no se renueva');
  s.db.run('UPDATE sessions SET expires_at=?', Date.now() + 864e5);
  await c.get('/api/auth/session'); assert.match(c.setCookie, /Max-Age/);
  assert.ok(s.db.get('SELECT expires_at e FROM sessions').e > Date.now() + 100 * 864e5);
  s.db.run('UPDATE sessions SET expires_at=?', Date.now() - 1);
  assert.equal((await c.patch('/api/auth/me', { displayName: 'x' })).status, 401);
});

test('cambiar nombre y contraseña cierra las demás sesiones', async (t) => {
  const s = await start(t), c = await s.user('oga'), other = s.client();
  await other.post('/api/auth/login', { username: 'oga', password: 'password-1' });
  assert.equal((await c.patch('/api/auth/me', { displayName: ' Oga V ' })).body.user.displayName, 'Oga V');
  assert.equal((await c.patch('/api/auth/me', { password: 'password-2', currentPassword: 'mala' })).status, 403);
  assert.equal((await c.patch('/api/auth/me', { password: 'password-2', currentPassword: 'password-1' })).status, 200);
  assert.equal((await other.patch('/api/auth/me', {})).status, 401); assert.equal((await c.patch('/api/auth/me', {})).status, 200);
});

test('administración: solo el administrador, y no puede bloquearse a sí mismo', async (t) => {
  const s = await start(t), a = await s.admin(), c = await s.user('oga');
  assert.equal((await c.get('/api/admin')).status, 403); assert.equal((await s.client().get('/api/admin')).status, 401);
  const { users } = (await a.get('/api/admin')).body, me = users.find((u) => u.role === 'admin');
  assert.equal(users.length, 2); assert.ok(!('password_hash' in users[0]));
  assert.equal((await a.patch(`/api/admin/users/${me.id}`, { disabled: true })).status, 400);
  assert.equal((await a.patch('/api/admin/users/nadie', { disabled: true })).status, 404);
  assert.equal((await a.patch(`/api/admin/users/${c.user.id}`, { disabled: true })).body.disabled, true);
  assert.equal((await c.patch('/api/auth/me', {})).status, 401);
  assert.equal((await c.post('/api/auth/login', { username: 'oga', password: 'password-1' })).status, 403);
  await a.patch(`/api/admin/users/${c.user.id}`, { disabled: false, password: 'password-9' });
  assert.equal((await c.post('/api/auth/login', { username: 'oga', password: 'password-9' })).status, 200);
});

test('el primer administrador se crea una vez, con contraseña generada si no se da', async (t) => {
  const s = await start(t), db = openDb(':memory:'), log = console.log; console.log = () => {};
  try { await ensureAdmin(db, { ...s.config, adminPassword: '' }); await ensureAdmin(db, s.config); } finally { console.log = log; }
  assert.equal(db.all('SELECT * FROM users').length, 1);
  const f = path.join(s.dir, 'admin-password'); assert.ok(fs.readFileSync(f, 'utf8').trim().length >= 12); assert.equal(fs.statSync(f).mode & 0o777, 0o600);
});

test('sin configurar un proxy, nadie puede declarar otra dirección ni fingir HTTPS', async (t) => {
  const s = await start(t, { LOGIN_MAX_ATTEMPTS: '3' }), c = s.client(); await s.user('oga');
  const go = (i, password) => c.post('/api/auth/login', { username: 'oga', password }, { 'x-forwarded-for': `1.2.3.${i}`, 'x-forwarded-proto': 'https' });
  assert.equal((await go(0, 'password-1')).status, 200); assert.doesNotMatch(c.setCookie, /Secure/);
  for (let i = 0; i < 3; i++) assert.equal((await go(i, 'mala')).status, 401);
  assert.equal((await go(9, 'password-1')).status, 429);
});
