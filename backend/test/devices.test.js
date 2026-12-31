import assert from 'node:assert/strict';
import test from 'node:test';
import { start } from './helpers.js';

const LOGIN = { username: 'oga', password: 'password-1' };
/** Un móvil con la aplicación: manda su llave y nunca una cookie. */
const phone = async (s, label = 'Pixel 9', body = LOGIN) => {
  const c = s.client(), r = await c.post('/api/auth/login', { ...body, app: true, label }), key = r.body.key, h = { authorization: `Bearer ${key}` };
  return { r, key, c, get: (u) => c.get(u, undefined, h), post: (u, b) => c.post(u, b, h), patch: (u, b) => c.patch(u, b, h), del: (u) => c.delete(u, undefined, h) };
};

test('la aplicación entra con una llave propia, sin cookie, y con ella se sincroniza', async (t) => {
  const s = await start(t); await s.user('oga'); const m = await phone(s);
  assert.equal(m.r.status, 200); assert.match(m.key, /^[\w-]{43}$/); assert.equal(m.r.headers.get('set-cookie'), null); assert.equal(m.r.body.user.username, 'oga');
  assert.equal((await m.get('/api/auth/session')).body.user.username, 'oga'); assert.equal((await m.post('/api/sync', { v: 2, device: 'aaaaaa', cursor: null, groups: [] })).status, 200);
  assert.doesNotMatch(JSON.stringify(s.db.all('SELECT * FROM sessions')), new RegExp(m.key), 'solo se guarda su huella');
  // La web no recibe ninguna llave, y ninguna de las dos sirve en el sitio de la otra.
  const w = s.client(), r = await w.post('/api/auth/login', LOGIN); assert.equal(r.body.key, undefined); const cookie = w.cookie.split('=')[1];
  assert.equal((await s.client().get('/api/auth/devices', undefined, { authorization: `Bearer ${cookie}` })).status, 401); assert.equal((await s.client().get('/api/auth/devices', undefined, { cookie: `ogaspendio_session=${m.key}` })).status, 401);
  for (const bad of ['Bearer', 'Bearer corta', `Basic ${m.key}`, `Bearer ${m.key}x`]) assert.equal((await w.get('/api/auth/devices', undefined, { authorization: bad })).status, 401, bad);
});

test('una cuenta nueva desde la aplicación también recibe su llave', async (t) => {
  const s = await start(t), r = await s.client().post('/api/auth/register', { ...LOGIN, app: true, label: 'Móvil' }); assert.equal(r.status, 201); assert.match(r.body.key, /^[\w-]{43}$/); assert.equal(r.headers.get('set-cookie'), null);
  for (const b of [{ app: 'si' }, { label: 7 }, { label: 'x'.repeat(61) }]) assert.equal((await s.client().post('/api/auth/login', { ...LOGIN, ...b })).status, 400, JSON.stringify(b).slice(0, 30));
});

test('la llave se alarga con el uso, caduca sin él y deja de valer al salir', async (t) => {
  const s = await start(t); await s.user('oga'); const m = await phone(s), left = () => s.db.get("SELECT expires_at e FROM sessions WHERE kind='app'").e - Date.now();
  s.db.run('UPDATE sessions SET expires_at=?', Date.now() + 864e5); const r = await m.get('/api/auth/devices'); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null); assert.ok(left() > 100 * 864e5);
  await m.post('/api/auth/logout', {}); assert.equal((await m.get('/api/auth/devices')).status, 401);
  const n = await phone(s); s.db.run('UPDATE sessions SET expires_at=?', Date.now() - 1); assert.equal((await n.get('/api/auth/devices')).status, 401);
});

test('cada quien ve sus dispositivos y puede retirar cualquiera', async (t) => {
  const s = await start(t), c = await s.user('oga', { label: 'Linux · Chrome' }), other = await s.user('ana'), m = await phone(s);
  s.db.run("UPDATE sessions SET last_seen=5 WHERE kind='app'"); await m.get('/api/auth/session'); assert.ok(s.db.get("SELECT last_seen l FROM sessions WHERE kind='app'").l > 5, 'se apunta cuándo se usó por última vez');
  const { devices } = (await c.get('/api/auth/devices')).body; assert.deepEqual(devices.map((d) => [d.kind, d.label, d.current]).sort(), [['app', 'Pixel 9', false], ['web', 'Linux · Chrome', true]]);
  const id = devices.find((d) => d.kind === 'app').id; assert.match(id, /^[0-9a-f]{16}$/);
  assert.equal((await other.delete(`/api/auth/devices/${id}`)).status, 404, 'los de otra persona, no'); assert.equal((await c.delete('/api/auth/devices/%25')).status, 404); assert.equal((await m.get('/api/auth/devices')).status, 200);
  assert.equal((await c.delete(`/api/auth/devices/${id}`)).status, 200); assert.equal((await m.get('/api/auth/devices')).status, 401); assert.equal((await c.get('/api/auth/devices')).body.devices.length, 1);
});

test('al cambiar la contraseña, este móvil recibe otra llave y los demás salen', async (t) => {
  const s = await start(t), c = await s.user('oga'), m = await phone(s), r = await m.patch('/api/auth/me', { password: 'password-2', currentPassword: 'password-1' });
  assert.match(r.body.key, /^[\w-]{43}$/); assert.notEqual(r.body.key, m.key); assert.equal(r.headers.get('set-cookie'), null); assert.equal((await m.get('/api/auth/devices')).status, 401); assert.equal((await c.get('/api/auth/devices')).status, 401);
  const { devices } = (await c.get('/api/auth/devices', undefined, { authorization: `Bearer ${r.body.key}` })).body; assert.deepEqual(devices.map((d) => [d.label, d.current]), [['Pixel 9', true]]);
  assert.equal((await m.c.patch('/api/auth/me', { displayName: 'Oga' }, { authorization: `Bearer ${r.body.key}` })).body.key, undefined, 'sin cambiarla, la llave es la misma');
});

test('la aplicación se presenta como https://localhost; una web con cookie no puede hacerse pasar por ella', async (t) => {
  const s = await start(t), c = await s.user('oga'), origin = 'https://localhost', cookie = c.cookie;
  assert.equal((await fetch(`${s.base}/api/auth/login`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ ...LOGIN, app: true }) })).status, 200);
  assert.equal((await fetch(`${s.base}/api/auth/logout`, { method: 'POST', headers: { origin, cookie } })).status, 403); assert.equal((await fetch(`${s.base}/api/auth/logout`, { method: 'POST', headers: { origin: 'https://otra.web' } })).status, 403);
});

test('el servidor dice cuál es la última APK publicada, sin pedir cuenta', async (t) => {
  const s = await start(t, { APK_CODE: '41' }), none = await start(t); assert.deepEqual((await s.client().get('/api/version')).body, { apk: 41 }); assert.deepEqual((await none.client().get('/api/version')).body, { apk: null });
});
