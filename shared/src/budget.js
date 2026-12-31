/** Presupuestos mensuales por tag. Un gasto con varios cuenta entero en cada uno. Lo gastado se calcula siempre de los movimientos. */
import { byTag, periodOf, within } from './stats.js';

/** Desde qué parte del límite se avisa. */
export const NEAR = 0.8;
/** Uno por tag, con identificador fijo: dos dispositivos no lo duplican. @param {string} tag */
export const budgetId = (tag) => `pre-${tag}`;
/** @typedef {'ok' | 'near' | 'over'} State */
/** Gastar justo el límite no es pasarse. @param {number} spent @param {number} limit @returns {State} */
export const stateOf = (spent, limit) => (spent > limit ? 'over' : spent >= limit * NEAR ? 'near' : 'ok');

/**
 * Cómo va cada presupuesto en el mes de un día, de más apurado a menos.
 * @param {import('./stats.js').Move[]} moves @param {{ tag: string, amount: number }[]} budgets @param {string} date
 */
export function progress(moves, budgets, date) {
  const spent = new Map(byTag(within(moves, periodOf('mes', date)), 'expense').map((x) => [x.tag, x.amount]));
  return budgets.map((b) => { const s = spent.get(b.tag) ?? 0; return { tag: b.tag, limit: b.amount, spent: s, left: b.amount - s, share: s / b.amount, state: stateOf(s, b.amount) }; })
    .sort((a, b) => b.share - a.share || (a.tag < b.tag ? -1 : 1));
}
