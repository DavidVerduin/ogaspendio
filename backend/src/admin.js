import { Router } from 'express';
import { checkPassword, publicUser, setSetting } from './auth.js';
import { hashPassword } from './lib/password.js';
import { need } from './lib/util.js';
import { report } from './usage-report.js';
import { DEVICES, MODES } from '../../shared/src/usage.js';

const PERIODS = ['7', '30', '90', '180'];

/** Panel del administrador: usuarios y registro. */
export function createAdminRouter({ db, auth }) {
  const r = Router();
  const view = (u) => ({ ...publicUser(u), disabled: Boolean(u.disabled), createdAt: u.created_at });

  r.get('/', (_req, res) => res.json({ registrationOpen: auth.registrationOpen(), users: db.all('SELECT * FROM users ORDER BY created_at').map(view) }));
  // Resumen de la medición de uso. Solo cifras: ni quién es quién ni el detalle de cada intento.
  r.get('/usage', (req, res) => {
    const { days = '30', mode = 'create', device = '' } = req.query;
    need(PERIODS.includes(days), 'days: valor no válido'); need(MODES.includes(mode), 'mode: valor no válido'); need(device === '' || DEVICES.includes(device), 'device: valor no válido');
    const from = new Date(Date.now() - Number(days) * 864e5).toISOString().slice(0, 10);
    res.json(report(db.all("SELECT * FROM usage WHERE day>? AND mode=? AND (?='' OR device=?)", from, mode, device, device)));
  });
  r.patch('/settings', (req, res) => {
    need(typeof req.body.registrationOpen === 'boolean', 'registrationOpen: valor no válido');
    setSetting(db, 'registrationOpen', req.body.registrationOpen);
    res.json({ registrationOpen: req.body.registrationOpen });
  });
  r.patch('/users/:id', async (req, res) => {
    const u = db.get('SELECT * FROM users WHERE id=?', req.params.id);
    need(u, 'El usuario no existe', 404);
    const { disabled, password } = req.body;
    if (disabled !== undefined) {
      need(typeof disabled === 'boolean', 'disabled: valor no válido');
      need(u.id !== req.user.id, 'No puedes desactivar tu propia cuenta');
      db.run('UPDATE users SET disabled=? WHERE id=?', disabled ? 1 : 0, u.id);
    }
    if (password !== undefined) db.run('UPDATE users SET password_hash=? WHERE id=?', await hashPassword(checkPassword(password)), u.id);
    if (disabled || password !== undefined) db.run('DELETE FROM sessions WHERE user_id=?', u.id);
    res.json(view(db.get('SELECT * FROM users WHERE id=?', u.id)));
  });
  return r;
}
