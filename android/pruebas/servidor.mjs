/** El servidor de verdad, en este equipo, para las pruebas del móvil. Desde el móvil emulado se llega a él por 10.0.2.2. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { until } from './movil.mjs';

const PASSWORD = 'clave-de-prueba';
export function createServer(port, more = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oga-')), env = { ...process.env, PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: PASSWORD, STATIC_DIR: '/nada', ...more }; let run, cookie;
  const call = async (method, route, body) => { const r = await fetch(`http://127.0.0.1:${port}/api${route}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) }); if (!r.ok) throw new Error(`${route}: ${r.status} ${await r.text()}`); cookie ??= r.headers.get('set-cookie')?.split(';')[0]; return r.json(); };
  return {
    async start() { run = spawn('node', ['--disable-warning=ExperimentalWarning', 'backend/src/server.js'], { env, stdio: 'ignore' }); await until('el servidor responde', async () => (await fetch(`http://127.0.0.1:${port}/api/health`)).ok); },
    async halt() { run.kill(); await new Promise((r) => { run.once('exit', r); }); },
    async end() { await this.halt(); fs.rmSync(dir, { recursive: true, force: true }); },
    /** Una petición desde otro navegador con la misma cuenta. */
    async web(method, route, body) { if (!cookie) await call('POST', '/auth/login', { username: 'admin', password: PASSWORD, label: 'Navegador de prueba' }); return call(method, route, body); },
    async enter(app, password = PASSWORD) { await app.see('Dirección de tu servidor'); await type(app, 'Dirección de tu servidor', `10.0.2.2:${port}`); await type(app, 'Usuario', 'admin'); await type(app, 'Contraseña', password); await app.tap('Entrar'); },
  };
}
/** Escribe en el campo que tenga esa etiqueta. */
export const type = (app, label, text) => app.eval(`(() => { const f = [...document.querySelectorAll('label')].find((l) => l.innerText.trim().split('\\n')[0] === ${JSON.stringify(label)}).querySelector('input'); f.value = ${JSON.stringify(text)}; for (const e of ['input', 'change']) f.dispatchEvent(new Event(e, { bubbles: true })); })()`);
/** Apunta un gasto tocando el teclado de la pantalla. */
export async function spend(app, keys, tag) { await app.tap('Apuntar gasto'); for (const k of keys) await app.tap(k === ',' ? 'Coma' : k); await app.tap(tag); await app.see(/ guardado/); }
