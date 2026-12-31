import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createAdminRouter } from './admin.js';
import { createAuth } from './auth.js';
import { fail } from './lib/util.js';
import { createOgacount } from './ogacount.js';
import { createSync } from './sync.js';
import { createUsage } from './usage.js';

const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version;
const CSP = Object.entries({
  'default-src': "'self'", 'script-src': "'self'", 'style-src': "'self' 'unsafe-inline'", 'img-src': "'self' data: blob:",
  'connect-src': "'self'", 'font-src': "'self' data:", 'worker-src': "'self'", 'manifest-src': "'self'", 'object-src': "'none'",
  'base-uri': "'self'", 'form-action': "'self'", 'frame-ancestors': "'none'",
}).map((x) => x.join(' ')).join('; ');

/**
 * Rechaza peticiones que modifican datos lanzadas desde otra web (además de la cookie SameSite=Strict).
 * La aplicación de Android se presenta como https://localhost y nunca lleva cookie: con cookie, es una web haciéndose pasar por ella.
 */
export function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o || (o === 'https://localhost' && !req.headers.cookie)) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}

export function createApp({ db, config, log = console }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use((req, res, next) => {
    res.set({ 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' });
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(req.method) && !sameOrigin(req)) fail(403, 'Origen no permitido');
    next();
  });
  const auth = createAuth(db, config);
  // Una importación viaja como un solo grupo: la sincronización admite cuerpos grandes; el resto, no.
  const small = express.json({ limit: '256kb' }), large = express.json({ limit: '20mb' });
  app.use((req, res, next) => (req.path === '/api/sync' ? auth.requireUser(req, res, () => large(req, res, next)) : small(req, res, next)));
  app.use((req, _res, next) => { if (!req.body || typeof req.body !== 'object') req.body = {}; next(); });

  app.get('/api/health', (_req, res) => { db.get('SELECT 1'); res.json({ status: 'ok', version: VERSION }); });
  // Sin cuenta a propósito: quien tiene que actualizar puede no poder entrar. No dice nada que no esté en GitHub.
  app.get('/api/version', (_req, res) => res.json({ apk: config.apk || null }));
  app.use('/api/auth', auth.router);
  app.use('/api', auth.requireUser);
  app.use('/api/admin', auth.requireAdmin, createAdminRouter({ db, auth }));
  app.use('/api', createSync({ db }));
  app.use('/api', createUsage({ db }));
  app.use('/api', createOgacount({ db, config }));
  app.use('/api', () => fail(404, 'No existe'));

  if (fs.existsSync(config.staticDir)) {
    const root = path.resolve(config.staticDir);
    // Los ficheros con hash no cambian; el resto se revalida siempre.
    app.use(express.static(root, { setHeaders: (res, f) => res.set('Cache-Control', /-[\w-]{8}\.(js|css|woff2?)$/.test(f) ? 'public, max-age=31536000, immutable' : 'no-cache') }));
    app.get(/^\/(?!api\/)[^.]*$/, (_req, res) => res.sendFile('index.html', { root }));
  }

  app.use((err, _req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500 && !err.expose) log.error('[http]', err);
    const message = err.type === 'entity.parse.failed' ? 'JSON inválido' : err.type === 'entity.too.large' ? 'Demasiado grande' : err.message;
    res.status(status).json({ error: status >= 500 && !err.expose ? 'Error interno' : message });
  });
  return app;
}
