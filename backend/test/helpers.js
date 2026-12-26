import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { ensureAdmin } from '../src/auth.js';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';

/** Servidor real en un puerto libre con base temporal. Cada cliente guarda su cookie. */
export async function start(t, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oga-'));
  const config = loadConfig({ ADMIN_PASSWORD: 'admin-pass-1', DATA_DIR: dir, STATIC_DIR: '/nonexistent', SIGNUP_MAX_PER_HOUR: '1000', ...env });
  const db = openDb(path.join(dir, 'ogaspendio.db'));
  await ensureAdmin(db, config);
  const errors = [];
  const server = http.createServer(createApp({ db, config, log: { error: (...a) => errors.push(a) } }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  const client = () => {
    const c = {
      cookie: '', setCookie: '',
      async req(method, url, body, headers = {}) {
        const r = await fetch(base + url, {
          method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), cookie: c.cookie, ...headers },
          body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
        });
        c.setCookie = r.headers.get('set-cookie') ?? '';
        if (c.setCookie) c.cookie = c.setCookie.split(';')[0];
        const raw = await r.text();
        let json = null;
        try { json = JSON.parse(raw); } catch { /* no es JSON */ }
        return { status: r.status, body: json, raw, headers: r.headers };
      },
    };
    for (const m of ['get', 'post', 'patch', 'put', 'delete']) c[m] = (u, b, h) => c.req(m.toUpperCase(), u, b, h);
    return c;
  };
  const user = async (username, extra = {}) => {
    const c = client();
    const r = await c.post('/api/auth/register', { username, password: 'password-1', ...extra });
    if (r.status !== 201) throw new Error(`registro: ${r.status} ${JSON.stringify(r.body)}`);
    c.user = r.body.user;
    return c;
  };
  const admin = async () => { const c = client(); await c.post('/api/auth/login', { username: 'admin', password: 'admin-pass-1' }); return c; };
  return { base, db, dir, config, client, user, admin, errors };
}
