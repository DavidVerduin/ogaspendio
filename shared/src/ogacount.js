/**
 * Gastos compartidos con Ogacount. Un movimiento repartido guarda en `amount` solo mi parte, que es lo que de verdad me cuesta;
 * el total va en `whole` y el gasto de allí, en `shared` («grupo/gasto»). Mi parte la calcula siempre Ogacount, nunca esta aplicación.
 */
import { hash } from './exchange.js';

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
