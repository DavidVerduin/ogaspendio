import { Router } from 'express';
import { view } from '../../shared/src/ops.js';
import { PREFS_ID } from '../../shared/src/schema.js';
import { tapsOf, validAfter, validAttempt } from '../../shared/src/usage.js';
import { need } from './lib/util.js';

export const KEEP_DAYS = 180;
const DAY = 864e5, dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Recibe la medición de uso. Repetir un envío no duplica nada. */
export function createUsage({ db, now = Date.now }) {
  const allowed = (user) => { const r = db.get('SELECT body FROM records WHERE user_id=? AND id=?', user, PREFS_ID); return (r ? view(JSON.parse(r.body)) : null)?.usage !== false; };
  const r = Router();
  r.post('/usage', (req, res) => {
    const user = req.user.id, { items } = req.body;
    need(Array.isArray(items) && items.length > 0 && items.length <= 100, 'items: entre 1 y 100');
    // Se rechaza el envío entero: algo fuera de la lista es un fallo de la aplicación, no un dato que convenga guardar a medias.
    need(items.every((x) => validAttempt(x) || validAfter(x)), 'Hay datos que no se pueden registrar');
    if (!allowed(user)) return res.json({ stored: 0 });
    const max = dayOf(now() + DAY);
    const stored = db.tx(() => items.reduce((n, x) => n + Number('after' in x
      ? db.run('UPDATE usage SET after=? WHERE user_id=? AND id=? AND after IS NULL', x.after, user, x.id).changes
      : db.run('INSERT INTO usage VALUES (?,?,?,?,?,?,?,?,?,?,?,?,NULL,?,?) ON CONFLICT DO NOTHING', user, x.id, x.day > max ? dayOf(now()) : x.day, x.mode, x.type, x.origin, x.device, x.online ? 1 : 0, x.version, x.ms, tapsOf(x), x.result, JSON.stringify(x.steps), now()).changes), 0));
    res.json({ stored });
  });
  return r;
}

/** Pasa a totales por día lo que supera el plazo y borra el detalle, en una sola transacción. */
export function purgeUsage(db, now = Date.now()) {
  const limit = dayOf(now - KEEP_DAYS * DAY);
  return db.tx(() => {
    db.run(`INSERT INTO usage_daily SELECT day, mode, device, version, result, COUNT(*), SUM(ms), SUM(taps), COUNT(after) FROM usage WHERE day<? GROUP BY day, mode, device, version, result
      ON CONFLICT DO UPDATE SET n=n+excluded.n, ms=ms+excluded.ms, taps=taps+excluded.taps, fixed=fixed+excluded.fixed`, limit);
    return Number(db.run('DELETE FROM usage WHERE day<?', limit).changes);
  });
}
