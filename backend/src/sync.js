import { Router } from 'express';
import { DEVICE, deviceOf, MAX_AHEAD_MS, msOf, RULE_DEVICE } from '../../shared/src/hlc.js';
import { summarize } from '../../shared/src/history.js';
import { applyOp, conflictsOf, MAX_GROUP, OP_VERSION, validateOp } from '../../shared/src/ops.js';
import { isRepeat } from '../../shared/src/repeat.js';
import { SCHEMA } from '../../shared/src/schema.js';
import { seedOps, SERVER_DEVICE } from '../../shared/src/seed.js';
import { need, newId, num, text } from './lib/util.js';

const PAGE = 2000, HISTORY = 40;
class Reject extends Error {}

/** Recibe lo pendiente de un dispositivo, lo fusiona y le devuelve lo que han hecho los demás. */
export function createSync({ db, now = Date.now }) {
  const record = (user, id) => { const r = db.get('SELECT body FROM records WHERE user_id=? AND id=?', user, id); return r ? JSON.parse(r.body) : null; };

  /** Aplica una operación ya validada. Debe ir dentro de una transacción. */
  function apply(user, device, op) {
    const rec = record(user, op.entityId);
    if (rec && rec.entity !== op.entity) throw new Reject('El identificador ya se usa para otro tipo de dato');
    if (!rec?.created && op.kind !== 'create') throw new Reject('El dato que se cambia no existe');
    for (const [field, entity] of Object.entries(SCHEMA[op.entity].refs)) {
      for (const id of [op.after[field] ?? []].flat()) if (!db.get('SELECT 1 FROM records WHERE user_id=? AND id=? AND entity=?', user, id, entity)) throw new Reject(`No existe lo que indica «${field}»`);
    }
    const conflicts = conflictsOf(rec, op);
    const { lastInsertRowid } = db.run('INSERT INTO ops(user_id,id,device,entity_id,body,conflicts,created_at) VALUES (?,?,?,?,?,?,?)',
      user, op.id, device, op.entityId, JSON.stringify(op), conflicts.length ? JSON.stringify(conflicts) : null, now());
    db.run('INSERT INTO records VALUES (?,?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET body=excluded.body', user, op.entityId, op.entity, JSON.stringify(applyOp(rec, op)));
    return { id: op.id, seq: Number(lastInsertRowid), conflicts };
  }

  /** Un grupo entra entero o no entra. Si ya se había recibido (se perdió la respuesta), se contesta lo mismo. */
  function receive(user, device, g) {
    try {
      return { group: g.group, ops: db.tx(() => g.ops.map((op) => {
        const bad = validateOp(op);
        if (bad) throw new Reject(bad);
        if (op.group !== g.group || (deviceOf(op.stamp) !== device && !isRepeat(op))) throw new Reject('La operación no corresponde a este envío');
        const old = db.get('SELECT seq, conflicts FROM ops WHERE user_id=? AND id=?', user, op.id);
        return old ? { id: op.id, seq: old.seq, conflicts: JSON.parse(old.conflicts ?? '[]') } : apply(user, device, op);
      })) };
    } catch (e) {
      if (!(e instanceof Reject)) throw e;
      return { group: g.group, error: e.message };
    }
  }

  function ensureSeed(user) {
    if (db.get('SELECT 1 FROM ops WHERE user_id=? LIMIT 1', user)) return;
    // Con la marca más antigua posible: lo que el usuario haya elegido antes de la primera sincronización siempre gana.
    db.tx(() => { for (const op of seedOps(0, newId)) apply(user, SERVER_DEVICE, op); });
  }

  const r = Router();
  r.post('/sync', (req, res) => {
    const user = req.user.id, { v, device, cursor, groups } = req.body;
    // Con otro formato no se mezcla nada: lo que tenga por enviar se queda en el dispositivo, que lo convierte y lo manda al actualizarse.
    need(v === OP_VERSION, 'Hay una versión nueva. Cierra la aplicación y vuelve a abrirla', 426);
    need(typeof device === 'string' && DEVICE.test(device) && device !== SERVER_DEVICE && device !== RULE_DEVICE, 'Dispositivo no válido');
    need(cursor === null || (Number.isSafeInteger(cursor) && cursor >= 0), 'Cursor no válido');
    need(Array.isArray(groups) && groups.every((g) => g && typeof g.group === 'string' && Array.isArray(g.ops) && g.ops.length > 0), 'Grupos no válidos');
    need(groups.reduce((a, g) => a + g.ops.length, 0) <= MAX_GROUP, 'Demasiadas operaciones juntas', 413);
    // Un reloj muy adelantado ganaría todos los conflictos: el dispositivo debe corregir sus marcas y reenviar.
    const limit = now() + MAX_AHEAD_MS;
    if (groups.some((g) => g.ops.some((o) => typeof o?.stamp === 'string' && msOf(o.stamp) > limit))) return res.status(409).json({ error: 'El reloj del dispositivo va adelantado', code: 'clock', now: now() });

    ensureSeed(user);
    db.run('INSERT INTO devices VALUES (?,?,?,?) ON CONFLICT(user_id,device) DO UPDATE SET label=excluded.label, last_seen=excluded.last_seen', user, device, text(req.body.label, 'label', { max: 60, def: '' }), now());
    const acks = groups.map((g) => receive(user, device, g));
    if (cursor === null) {
      const last = db.get('SELECT MAX(seq) m FROM ops WHERE user_id=?', user).m;
      return res.json({ now: now(), acks, snapshot: db.all('SELECT body FROM records WHERE user_id=?', user).map((x) => JSON.parse(x.body)), ops: [], cursor: last, more: false });
    }
    // Lo propio no se devuelve: ya va en `acks`.
    const rows = db.all('SELECT seq, device, body, conflicts FROM ops WHERE user_id=? AND seq>? ORDER BY seq LIMIT ?', user, cursor, PAGE + 1), more = rows.length > PAGE;
    const page = rows.slice(0, PAGE);
    res.json({
      now: now(), acks, cursor: page.at(-1)?.seq ?? cursor, more,
      ops: page.filter((x) => x.device !== device).map((x) => ({ seq: x.seq, op: JSON.parse(x.body), conflicts: JSON.parse(x.conflicts ?? '[]') })),
    });
  });

  const G = "json_extract(body, '$.group')", ofGroup = (user, group) => db.all(`SELECT seq, body, conflicts FROM ops WHERE user_id=? AND ${G}=? AND device<>? ORDER BY seq`, user, group, SERVER_DEVICE).map((x) => ({ seq: x.seq, op: JSON.parse(x.body), conflicts: JSON.parse(x.conflicts ?? '[]') }));
  r.get('/history', (req, res) => {
    const user = req.user.id, before = num(req.query.before === undefined ? undefined : Number(req.query.before), 'before', { min: 0, def: Number.MAX_SAFE_INTEGER, integer: true });
    const rows = db.all(`SELECT ${G} g, MAX(seq) s FROM ops WHERE user_id=? AND device<>? GROUP BY g HAVING s<? ORDER BY s DESC LIMIT ?`, user, SERVER_DEVICE, before, HISTORY + 1);
    const items = rows.slice(0, HISTORY).map(({ g, s }) => {
      const list = ofGroup(user, g), target = list[0].op.undoes && db.get(`SELECT ${G} g FROM ops WHERE user_id=? AND id=?`, user, list[0].op.undoes);
      return { ...summarize(list, target?.g ?? null), seq: s };
    });
    res.json({ items, more: rows.length > HISTORY, devices: Object.fromEntries(db.all('SELECT device, label FROM devices WHERE user_id=?', user).map((d) => [d.device, d.label])) });
  });
  r.get('/history/:group', (req, res) => { const list = ofGroup(req.user.id, req.params.group); need(list.length, 'No existe', 404); res.json({ ops: list.map((x) => x.op) }); });
  return r;
}

/** Rehace los registros de un usuario a partir de su histórico. Sirve para comprobar que ambos coinciden. */
export function rebuild(db, user) {
  const out = new Map();
  for (const x of db.all('SELECT body FROM ops WHERE user_id=? ORDER BY seq', user)) { const op = JSON.parse(x.body); out.set(op.entityId, applyOp(out.get(op.entityId), op)); }
  return out;
}
