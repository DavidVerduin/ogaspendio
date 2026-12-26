/** Presupuestos mensuales por categoría. Lo gastado se calcula siempre de los movimientos. */
import { byCategory, periodOf, within } from './stats.js';

/** Desde qué parte del límite se avisa. */
export const NEAR = 0.8;
/** Uno por categoría, con identificador fijo: dos dispositivos no lo duplican. @param {string} category */
export const budgetId = (category) => `pre-${category}`;
/** @typedef {'ok' | 'near' | 'over'} State */
/** Gastar justo el límite no es pasarse. @param {number} spent @param {number} limit @returns {State} */
export const stateOf = (spent, limit) => (spent > limit ? 'over' : spent >= limit * NEAR ? 'near' : 'ok');

/**
 * Cómo va cada presupuesto en el mes de un día, de más apurado a menos.
 * @param {import('./stats.js').Move[]} moves @param {{ category: string, amount: number }[]} budgets @param {string} date
 */
export function progress(moves, budgets, date) {
  const spent = new Map(byCategory(within(moves, periodOf('mes', date)), 'expense').map((x) => [x.category, x.amount]));
  return budgets.map((b) => { const s = spent.get(b.category) ?? 0; return { category: b.category, limit: b.amount, spent: s, left: b.amount - s, share: s / b.amount, state: stateOf(s, b.amount) }; })
    .sort((a, b) => b.share - a.share || (a.category < b.category ? -1 : 1));
}
