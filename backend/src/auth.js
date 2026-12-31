import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { hashPassword, verifyPassword } from './lib/password.js';
import { createLimiter } from './lib/ratelimit.js';
import { fail, need, newId, now, text } from './lib/util.js';

const COOKIE = 'ogaspendio_session', SEEN_MS = 60_000;
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

export const publicUser = (u) => ({ id: u.id, username: u.username, displayName: u.display_name, role: u.role });

export function getSetting(db, key, def) {
  const r = db.get('SELECT value FROM settings WHERE key=?', key);
  return r ? JSON.parse(r.value) : def;
}
export const setSetting = (db, key, value) =>
  db.run('INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));

export function checkPassword(v) {
  need(typeof v === 'string' && v.length >= 8, 'La contraseña debe tener al menos 8 caracteres');
  need(v.length <= 200, 'La contraseña es demasiado larga');
  return v;
}

/** Crea el administrador en el primer arranque. Sin ADMIN_PASSWORD se genera y se guarda en data/admin-password. */
export async function ensureAdmin(db, config) {
  if (db.get("SELECT 1 FROM users WHERE role='admin'")) return;
  const password = config.adminPassword || crypto.randomBytes(9).toString('base64url');
  db.run("INSERT INTO users(id,username,display_name,password_hash,role,created_at) VALUES (?,?,?,?,'admin',?)",
    newId(), config.adminUsername, 'Administrador', await hashPassword(password), now());
  if (!config.adminPassword && config.dataDir !== ':memory:') {
    fs.writeFileSync(path.join(config.dataDir, 'admin-password'), password + '\n', { mode: 0o600 });
    console.log('[auth] administrador creado; contraseña en admin-password dentro de la carpeta de datos');
  }
}

/** La web entra con una cookie que el navegador no deja leer; la aplicación de Android, con una llave propia que manda en cada petición. Las dos se pueden retirar. */
export function createAuth(db, config) {
  // Secure solo si la petición llegó por HTTPS: así también se puede entrar por la red local.
  const cookie = (res, value, maxAge) => res.setHeader('Set-Cookie',
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${res.req.secure ? '; Secure' : ''}`);
  const tokenOf = (req) => (req.headers.authorization
    ? { kind: 'app', token: /^Bearer ([\w-]{43})$/.exec(req.headers.authorization)?.[1] }
    : { kind: 'web', token: new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(req.headers.cookie || '')?.[1] });
  const ttl = config.sessionDays * 864e5;

  /** Usuario de la petición, o null. Con uso, la sesión se alarga: una PWA instalada no debe pedir la contraseña cada poco. */
  function userOf(req) {
    const { kind, token } = tokenOf(req), t = Date.now();
    if (!token) return null;
    const u = db.get('SELECT u.*, s.expires_at, s.last_seen FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.kind=?', sha(token), kind);
    if (!u || u.disabled || u.expires_at <= t) return null;
    req.access = { hash: sha(token), kind, token, renew: u.expires_at - t < ttl / 2 };
    if (t - u.last_seen > SEEN_MS) db.run('UPDATE sessions SET last_seen=? WHERE token_hash=?', t, req.access.hash);
    return u;
  }
  /** El dispositivo que entra, tal como se presenta. */
  const deviceOf = ({ app = false, label }) => { need(typeof app === 'boolean', 'Petición no válida'); return { app, label: text(label, 'Dispositivo', { max: 60, def: '' }) }; };
  /** Le da acceso. La aplicación recibe su llave en la respuesta; la web, una cookie. */
  function open(res, userId, { app, label }) {
    const token = crypto.randomBytes(32).toString('base64url'), t = Date.now();
    db.run('DELETE FROM sessions WHERE expires_at<=?', t);
    db.run('INSERT INTO sessions(token_hash,user_id,expires_at,kind,label,created_at,last_seen) VALUES (?,?,?,?,?,?,?)', sha(token), userId, t + ttl, app ? 'app' : 'web', label, t, t);
    if (!app) cookie(res, token, Math.floor(ttl / 1000));
    return app ? { key: token } : {};
  }

  const renew = (req, res) => {
    if (!req.access?.renew) return;
    db.run('UPDATE sessions SET expires_at=? WHERE token_hash=?', Date.now() + ttl, req.access.hash);
    if (req.access.kind === 'web') cookie(res, req.access.token, Math.floor(ttl / 1000));
  };
  const requireUser = (req, res, next) => { req.user = userOf(req) || fail(401, 'Inicia sesión para continuar'); renew(req, res); next(); };
  const requireAdmin = (req, _res, next) => { need(req.user?.role === 'admin', 'Solo para administradores', 403); next(); };

  const logins = createLimiter({ max: config.loginMaxAttempts, windowMs: config.loginWindowMs });
  const accounts = createLimiter({ max: config.loginMaxAttempts * 10, windowMs: config.loginWindowMs });
  const signups = createLimiter({ max: config.signupMaxPerHour, windowMs: 60 * 60_000 });
  const guard = (lim, keys) => {
    const wait = Math.max(...keys.map((k) => lim.blocked(k)));
    need(!wait, `Demasiados intentos. Prueba dentro de ${Math.ceil(wait / 60)} min`, 429);
  };

  const router = Router();
  const registrationOpen = () => getSetting(db, 'registrationOpen', config.registrationOpen);

  router.get('/session', (req, res) => {
    const u = userOf(req);
    renew(req, res);
    res.json({ user: u ? publicUser(u) : null, registrationOpen: registrationOpen() });
  });

  router.post('/register', async (req, res) => {
    guard(signups, [req.ip]);
    const who = deviceOf(req.body), username = text(req.body.username, 'Usuario', { min: 3, max: 30 }).toLowerCase();
    need(/^[a-z0-9._-]+$/.test(username), 'Usuario: solo letras sin acento, números, punto y guiones');
    const displayName = text(req.body.displayName || req.body.username, 'Nombre visible', { min: 1, max: 40 });
    const password = checkPassword(req.body.password);
    need(registrationOpen(), 'El registro está cerrado', 403);
    signups.hit(req.ip);
    const hash = await hashPassword(password);
    need(!db.get('SELECT 1 FROM users WHERE username=?', username), 'Ese nombre de usuario ya existe', 409);
    const id = newId();
    db.run('INSERT INTO users(id,username,display_name,password_hash,created_at) VALUES (?,?,?,?,?)', id, username, displayName, hash, now());
    const key = open(res, id, who);
    res.status(201).json({ user: publicUser(db.get('SELECT * FROM users WHERE id=?', id)), ...key });
  });

  router.post('/login', async (req, res) => {
    const who = deviceOf(req.body), username = String(req.body.username ?? '').trim().toLowerCase().slice(0, 60);
    // Por origen, y por usuario con más margen: así un tercero no deja fuera a nadie con unos pocos fallos.
    const ip = `ip:${req.ip}`, user = `user:${username}`;
    guard(logins, [ip]); guard(accounts, [user]);
    // Se cuenta antes de comprobar: si no, muchas peticiones a la vez se saltarían el límite.
    logins.hit(ip); accounts.hit(user);
    const u = db.get('SELECT * FROM users WHERE username=?', username);
    const ok = await verifyPassword(String(req.body.password ?? '').slice(0, 200), u?.password_hash);
    if (!ok) fail(401, 'Usuario o contraseña incorrectos');
    need(!u.disabled, 'Esta cuenta está desactivada', 403);
    logins.reset(ip); accounts.reset(user);
    res.json({ user: publicUser(u), ...open(res, u.id, who) });
  });

  router.post('/logout', (req, res) => {
    const { kind, token } = tokenOf(req);
    if (token) db.run('DELETE FROM sessions WHERE token_hash=? AND kind=?', sha(token), kind);
    if (kind === 'web') cookie(res, '', 0);
    res.json({ ok: true });
  });

  // El identificador que se enseña es el principio de la huella: no sirve para entrar.
  router.get('/devices', requireUser, (req, res) => res.json({
    devices: db.all('SELECT token_hash, kind, label, created_at createdAt, last_seen lastSeen FROM sessions WHERE user_id=? AND expires_at>? ORDER BY last_seen DESC, token_hash', req.user.id, Date.now())
      .map(({ token_hash: h, ...d }) => ({ id: h.slice(0, 16), ...d, current: h === req.access.hash })),
  }));
  router.delete('/devices/:id', requireUser, (req, res) => {
    need(/^[0-9a-f]{16}$/.test(req.params.id) && db.run('DELETE FROM sessions WHERE user_id=? AND substr(token_hash,1,16)=?', req.user.id, req.params.id).changes, 'Ese dispositivo ya no está', 404);
    res.json({ ok: true });
  });

  router.patch('/me', requireUser, async (req, res) => {
    let key = {};
    if (req.body.displayName !== undefined)
      db.run('UPDATE users SET display_name=? WHERE id=?', text(req.body.displayName, 'Nombre visible', { min: 1, max: 40 }), req.user.id);
    if (req.body.password !== undefined) {
      const tries = `pw:${req.user.id}`;
      guard(logins, [tries]); logins.hit(tries);
      if (!(await verifyPassword(String(req.body.currentPassword ?? ''), req.user.password_hash))) {
        fail(403, 'La contraseña actual no es correcta');
      }
      logins.reset(tries);
      db.run('UPDATE users SET password_hash=? WHERE id=?', await hashPassword(checkPassword(req.body.password)), req.user.id);
      const { label } = db.get('SELECT label FROM sessions WHERE token_hash=?', req.access.hash) ?? { label: '' };
      db.run('DELETE FROM sessions WHERE user_id=?', req.user.id); // los demás dispositivos vuelven a entrar
      key = open(res, req.user.id, { app: req.access.kind === 'app', label });
    }
    res.json({ user: publicUser(db.get('SELECT * FROM users WHERE id=?', req.user.id)), ...key });
  });

  return { router, requireUser, requireAdmin, userOf, registrationOpen };
}
