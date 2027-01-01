import { Router } from 'express';
import { markOf, MAX_TITLE, slotOf } from '../../shared/src/ogacount.js';
import { ID, isDate, MAX_AMOUNT } from '../../shared/src/schema.js';
import { fail, HttpError, need, newId, now, num, text } from './lib/util.js';

export const MAX_ITEMS = 100;
/** Un número de cambio al que no se llega: pide el grupo sin sus gastos. Ogacount admite 15 cifras. */
const NEVER = 999_999_999_999_999;
const GROUP = /^[\w-]{20,64}$/, THING = /^[\w-]{1,64}$/;
/** El fallo está en Ogacount o en el camino: se cuenta tal cual, porque no revela nada de aquí. */
const down = (message) => { throw Object.assign(new HttpError(503, message), { expose: true }); };

/**
 * Intermediario con Ogacount. El navegador no puede hablar con él directamente (es otra web), y así la llave de esa sesión no sale del servidor.
 * Aquí no se decide nada sobre los datos: quien cambia los movimientos es el dispositivo, con el motor de siempre.
 */
export function createOgacount({ db, config, timeoutMs = 15_000 }) {
  const forget = (user) => db.run('DELETE FROM ogacount WHERE user_id=?', user);
  async function call(token, method, path, body) {
    let r, out;
    try {
      r = await fetch(`${config.ogacountUrl}/api/v1${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { cookie: `ogacount_session=${token}` } : {}) }, body: body && JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
      out = await r.json();
    } catch { down('Ogacount no responde. Prueba dentro de un rato'); }
    if (r.status >= 500) down('Ogacount ha tenido un fallo. Prueba dentro de un rato');
    return { status: r.status, out, headers: r.headers };
  }
  /**
   * Habla en nombre de quien pregunta. Los códigos se traducen: un 401 de allí no significa que haya que volver a entrar aquí.
   * Allí es también la respuesta de un grupo en el que no se está, así que se pregunta por la sesión antes de darla por caducada.
   */
  const as = (user) => {
    const token = db.get('SELECT token FROM ogacount WHERE user_id=?', user)?.token; need(token, 'Conecta antes con Ogacount', 409);
    const check = async () => { if (!(await call(token, 'GET', '/session')).out.user) { forget(user); fail(409, 'La conexión con Ogacount ha caducado. Vuelve a conectar'); } };
    const ask = async (method, path, body, { allow = [] } = {}) => {
      const { status, out } = await call(token, method, path, body);
      if (status === 401) await check();
      if (status >= 400 && !allow.includes(status)) fail(status === 401 ? 403 : [403, 404, 429].includes(status) ? status : 422, `Ogacount: ${out.error ?? `error ${status}`}`);
      return { status, out };
    };
    return Object.assign(ask, { check });
  };
  const groupId = (req) => { need(GROUP.test(req.params.group), 'Grupo no válido'); return req.params.group; };
  /** El grupo, quién soy en él y sus participantes. Sin gastos, salvo que se pidan. */
  async function open(ask, id, expenses = false) {
    const [{ out: lobby }, { out: snap }] = await Promise.all([ask('GET', `/groups/${id}/me`), ask('GET', `/groups/${id}${expenses ? '' : `?since=${NEVER}`}`)]);
    need(lobby.me, 'Entra en ese grupo de Ogacount y di quién eres', 422); need(snap.group.currency === 'EUR', 'Ese grupo no está en euros', 422);
    return { me: lobby.me, name: snap.group.name, archived: snap.group.archived, members: snap.group.members.filter((m) => m.active).map(({ id: member, name, weight }) => ({ id: member, name, weight })), expenses: snap.expenses };
  }
  /** Mi parte de cada gasto, según Ogacount. En los ingresos llega en negativo. */
  const shares = async (ask, id, me) => new Map((await ask('GET', `/groups/${id}/balances/${me}`)).out.lines.map((l) => [l.expense, Math.abs(l.share)]));
  /** Hace una cosa tras otra y para en el primer fallo: lo ya hecho se cuenta, para que aquí quede apuntado. */
  async function each(list, fn) {
    const done = [];
    for (const x of list) try { done.push(await fn(x)); } catch (e) { if (!(e instanceof HttpError)) throw e; return { done, error: e.message }; }
    return { done, error: null };
  }

  const r = Router(), base = '/ogacount';
  r.get(base, (req, res) => res.json({ name: db.get('SELECT name FROM ogacount WHERE user_id=?', req.user.id)?.name ?? null }));
  r.post(`${base}/session`, async (req, res) => {
    const username = text(req.body.username, 'Usuario', { min: 1, max: 60 }), { password } = req.body; need(typeof password === 'string' && password.length <= 200, 'Contraseña: texto obligatorio');
    const { status, out, headers } = await call(null, 'POST', '/session', { username, password });
    need(status < 400, out.error ?? 'No se ha podido entrar en Ogacount', status === 429 ? 429 : 422);
    const token = /(?:^|[;,]\s*)ogacount_session=([\w-]+)/.exec(headers.get('set-cookie') ?? '')?.[1]; if (!token) down('Ogacount ha contestado algo que no se entiende');
    const name = String(out.displayName ?? username).slice(0, 80);
    db.run('INSERT INTO ogacount VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET token=excluded.token, name=excluded.name, created_at=excluded.created_at', req.user.id, token, name, now());
    res.json({ name });
  });
  r.delete(`${base}/session`, async (req, res) => {
    const token = db.get('SELECT token FROM ogacount WHERE user_id=?', req.user.id)?.token; forget(req.user.id);
    if (token) await call(token, 'DELETE', '/session').catch(() => {}); // si no contesta, allí caduca sola
    res.json({ name: null });
  });
  r.get(`${base}/groups`, async (req, res) => {
    const ask = as(req.user.id); await ask.check(); // sin sesión, allí no hay error: la lista llega vacía
    const { out } = await ask('GET', '/groups');
    res.json({ groups: out.groups.map((g) => ({ id: g.id, name: g.name, archived: g.archived, ready: g.me !== null && g.currency === 'EUR' })) });
  });
  r.get(`${base}/groups/:group`, async (req, res) => { const { me, name, archived, members } = await open(as(req.user.id), groupId(req)); res.json({ me, name, archived, members }); });

  /** Los gastos del grupo con mi parte, también los borrados. Los pagos entre personas no son gastos. */
  r.get(`${base}/groups/:group/expenses`, async (req, res) => {
    const id = groupId(req), ask = as(req.user.id), { me } = await open(ask, id), mine = await shares(ask, id, me);
    // Los gastos, después de las partes: lo que se cree o se borre entre medias no puede parecer un gasto en el que no participo.
    const { expenses } = (await ask('GET', `/groups/${id}`)).out;
    res.json({ expenses: expenses.filter((e) => e.kind !== 'transfer').map((e) => ({ id: e.id, kind: e.kind, title: e.title, date: e.date, deleted: e.deleted, total: totalOf(e), share: mine.get(e.id) ?? 0 })) });
  });

  /** Crea allí un gasto por movimiento, pagado por mí, entre `members` según sus coeficientes. */
  r.post(`${base}/groups/:group/expenses`, async (req, res) => {
    const id = groupId(req), { items, members } = req.body, ask = as(req.user.id);
    need(Array.isArray(items) && items.length > 0 && items.length <= MAX_ITEMS, `Se pueden repartir hasta ${MAX_ITEMS} de una vez`);
    for (const x of items) { need(typeof x?.movement === 'string' && ID.test(x.movement), 'Movimiento no válido'); need(isDate(x.date), 'Fecha no válida'); num(x.amount, 'Importe', { min: 1, max: MAX_AMOUNT }); need(Number.isSafeInteger(x.amount), 'Importe no válido'); x.title = text(x.title, 'Concepto', { min: 1, max: MAX_TITLE }); }
    const g = await open(ask, id, true), known = new Map(g.expenses.map((e) => [e.id, e.deleted])), weight = new Map(g.members.map((m) => [m.id, m.weight]));
    need(Array.isArray(members) && members.length > 1 && new Set(members).size === members.length && members.every((m) => weight.has(m)), 'Elige con quién se reparte'); need(members.includes(g.me), 'Tienes que estar entre quienes lo reparten', 422);
    const split = members.map((member) => ({ member, mode: 'weight', value: weight.get(member) || 1 }));
    const { done, error } = await each(items, async (x) => {
      const slot = slotOf(markOf(req.user.id, x.movement), known);
      // La línea lleva un nombre distinto cada vez: de él depende a quién le toca el céntimo que sobra.
      // 409: lo acaba de crear otro envío igual. Es el mismo gasto.
      if (!slot.exists) await ask('POST', `/groups/${id}/commands`, { id: newId(), type: 'expense.create', expense: { id: slot.id, title: x.title, date: x.date, payers: [{ member: g.me, amount: null }], items: [{ id: newId(), name: '', amount: x.amount, shares: split }] } }, { allow: [409] });
      known.set(slot.id, false); return { movement: x.movement, expense: slot.id, total: slot.exists ? totalOf(g.expenses.find((e) => e.id === slot.id)) : x.amount };
    });
    const mine = done.length ? await shares(ask, id, g.me) : new Map();
    res.json({ done: done.map((x) => ({ ...x, share: mine.get(x.expense) ?? 0 })), error });
  });
  /** Borra allí esos gastos. Si alguno ya no está, da igual. */
  r.post(`${base}/groups/:group/remove`, async (req, res) => {
    const id = groupId(req), { expenses } = req.body, ask = as(req.user.id); need(Array.isArray(expenses) && expenses.length > 0 && expenses.length <= MAX_ITEMS && expenses.every((x) => typeof x === 'string' && THING.test(x)), 'Gastos no válidos');
    res.json(await each(expenses, async (expense) => { await ask('POST', `/groups/${id}/commands`, { id: newId(), type: 'expense.delete', expense }, { allow: [404] }); return expense; }));
  });
  return r;
}
/** Lo que suma un gasto de Ogacount en euros, con propina, impuestos y descuentos. Si se pagó en otra moneda, sus importes van en ella y `from` de esa son `to` céntimos. */
export function totalOf(e) {
  const sum = e.items.reduce((a, x) => a + x.amount, 0) + e.extras.reduce((a, x) => a + (x.kind === 'discount' ? -x.amount : x.amount), 0); if (!e.exchange) return sum;
  const from = BigInt(e.exchange.from); return Number((BigInt(sum) * BigInt(e.exchange.to) * 2n + from) / (from * 2n));
}
