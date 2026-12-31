/**
 * Gastos compartidos con Ogacount. Un movimiento repartido guarda en `amount` solo mi parte, que es lo que de verdad me cuesta;
 * el total va en `whole` y el gasto de allí, en `shared` («grupo/gasto»). Mi parte la calcula siempre Ogacount, nunca esta aplicación.
 */
import { hash } from './exchange.js';
import { isDate } from './schema.js';

/** @typedef {import('./stats.js').Move & { id: string, note?: string | null, whole?: number | null, shared?: string | null }} Shared */
/** @typedef {{ total: number, share: number }} Part total del gasto y mi parte, en céntimos */
/** @typedef {import('../client/engine.js').Change} Change */
/** @typedef {{ id: string, name: string, weight: number }} Member */

export const MAX_TITLE = 80;
/** @param {string} group @param {string} expense */
export const linkOf = (group, expense) => `${group}/${expense}`;
/** @param {string | null | undefined} link */
export const splitLink = (link) => { const [group = '', expense = ''] = (link ?? '').split('/'); return { group, expense }; };

/** Cómo empiezan allí los gastos que salen de aquí. Con el usuario dentro: dos personas del mismo grupo pueden usar las dos esta aplicación. @param {string} user */
export const userMark = (user) => `oga-${hash(user)}-`;
/** Y los de un movimiento. Detrás va un número, por si se reparte, se deja de repartir y se vuelve a repartir. @param {string} user @param {string} movement */
export const markOf = (user, movement) => `${userMark(user)}${hash(movement)}-`;
/**
 * Qué gasto usar para un movimiento. Si ya hay uno sin borrar es que un envío anterior llegó aunque no lo supiéramos: se aprovecha.
 * @param {string} mark @param {ReadonlyMap<string, boolean>} known los que ya existen allí, y si están borrados
 */
export function slotOf(mark, known) { for (let n = 0; ; n++) { const id = mark + n, gone = known.get(id); if (!gone) return { id, exists: gone === false }; } }

/** Solo gastos, y una vez. @param {Shared} m */
export const canShare = (m) => m.type === 'expense' && !m.shared;
/** Lo repartí yo desde aquí, y no es algo que haya llegado de allí. @param {Shared} m @param {string} user */
export const sharedByMe = (m, user) => splitLink(m.shared).expense.startsWith(markOf(user, m.id));
/** Cómo se llamará allí. @param {string | null | undefined} note @param {string[]} tags */
export const titleOf = (note, tags) => (note?.trim() || tags.join(', ') || 'Gasto').slice(0, MAX_TITLE).trim();
/** Mi parte aproximada, para enseñarla antes de repartir: el céntimo que sobra lo adjudica Ogacount. @param {number} amount @param {Member[]} members @param {string} me */
export function guess(amount, members, me) { const sum = members.reduce((a, m) => a + m.weight, 0); return sum ? Math.round((amount * (members.find((m) => m.id === me)?.weight ?? 0)) / sum) : 0; }

/** Deja el movimiento con mi parte. Si no me toca nada, no es un gasto mío: se borra. @param {Shared} m @param {string} shared @param {Part} part @returns {Change[]} */
export function settle(m, shared, { total, share }) {
  if (share <= 0) return [{ do: 'delete', id: m.id }];
  return m.amount === share && m.whole === total && m.shared === shared ? [] : [{ do: 'edit', id: m.id, changes: { amount: share, whole: total, shared } }];
}
/** Vuelve a ser un gasto entero mío. @param {Shared} m @returns {Change} */
export const release = (m) => ({ do: 'edit', id: m.id, changes: { amount: m.whole ?? m.amount, whole: null, shared: null } });

/** @typedef {Part & { id: string, kind: string, title: string, date: string, deleted: boolean }} Remote gasto de Ogacount; `share`: lo que me toca */
/** Movimiento de aquí para un gasto de allí. Sale del gasto: dos dispositivos que sincronizan a la vez no lo duplican. @param {string} link */
export const importedId = (link) => `ogc-${hash(link)}`;

/**
 * Qué cambiar aquí para que coincida con Ogacount. No cambia nada por sí misma.
 * - Lo que salió de aquí se reconoce por su identificador y no llega dos veces. Si el enlace se perdió (se cortó a mitad, o se deshizo), se recupera.
 * - Lo que se borró aquí no vuelve, salvo con `again`; `hidden` dice cuántos son.
 * - Del resto se trae lo que tenga fecha desde `since`. Después solo se sigue el importe: la nota y los tags son de aquí.
 * @param {{ group: string, expenses: Remote[] }[]} groups
 * @param {{ user: string, movements: Shared[], known: (id: string) => boolean, account: string, since: string, at: number, again?: boolean }} o
 */
export function planSync(groups, { user, movements, known, account, since, at, again = false }) {
  /** @type {Map<string, Shared>} */
  const byLink = new Map(), byMark = new Map(), alive = new Set(movements.map((m) => m.id)), own = userMark(user);
  for (const m of movements) if (m.shared) byLink.set(m.shared, m); else if (canShare(m)) byMark.set(markOf(user, m.id), m);
  const out = { changes: /** @type {Change[]} */ ([]), added: 0, updated: 0, removed: 0, hidden: 0 };
  for (const { group, expenses } of groups) for (const e of expenses) {
    const link = linkOf(group, e.id), mine = e.id.startsWith(own), mark = e.id.replace(/\d+$/, ''), m = byLink.get(link) ?? (mine && !e.deleted ? byMark.get(mark) : undefined);
    if (m) {
      byMark.delete(mark);
      const change = !e.deleted ? settle(m, link, e)[0] : sharedByMe(m, user) ? release(m) : /** @type {Change} */ ({ do: 'delete', id: m.id });
      if (change) { out.changes.push(change); if (change.do === 'delete') out.removed++; else out.updated++; }
    } else if (!e.deleted && !mine && e.share > 0 && isDate(e.date) && e.date >= since) {
      const id = importedId(link), fields = { type: e.kind === 'income' ? 'income' : 'expense', amount: e.share, whole: e.total, shared: link, date: e.date, at: at + out.added, note: e.title, tags: [], account, toAccount: null };
      if (alive.has(id)) continue; // está aquí sin su enlace: se deshizo un cambio suyo, y no hay nada que traer
      if (known(id) && !again) { out.hidden++; continue; }
      out.changes.push({ do: 'set', entity: 'movement', id, fields }); out.added++;
    }
  }
  return out;
}
