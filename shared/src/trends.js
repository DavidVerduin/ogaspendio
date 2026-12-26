/** Evolución por meses y comparación entre dos periodos. Todo en céntimos y calculado de los movimientos. */
import { byCategory, periodOf, shiftPeriod, within } from './stats.js';

/** @typedef {import('./stats.js').Move} Move */

/** Total de cada mes, del más antiguo al que contiene `date`. @param {Move[]} list @param {string} date @param {number} [n] @returns {{ from: string, amount: number }[]} */
export function byMonth(list, date, n = 12) {
  const out = Array.from({ length: n }, (_, i) => ({ from: shiftPeriod('mes', date, i - n + 1), amount: 0 })), at = new Map(out.map((x) => [x.from.slice(0, 7), x]));
  for (const m of list) { const x = at.get(m.date.slice(0, 7)); if (x) x.amount += m.amount; }
  return out;
}
/** Media de los meses ya terminados, sin contar los anteriores al primer gasto. Null si no hay ninguno. @param {{ from: string, amount: number }[]} months @param {string} now @returns {number | null} */
export function average(months, now) {
  const done = months.filter((m) => m.from.slice(0, 7) < now.slice(0, 7)), first = done.findIndex((m) => m.amount > 0);
  return first < 0 ? null : Math.round(done.slice(first).reduce((a, m) => a + m.amount, 0) / (done.length - first));
}
/**
 * Los dos periodos que se comparan. El mes en curso se compara hasta el mismo día: contra un mes entero siempre parecería que se gasta menos.
 * @param {string} date @param {'mes' | 'anio'} back con el mes anterior o con el mismo mes del año pasado @param {string} now
 */
export function pair(date, back, now) {
  const cur = periodOf('mes', date), prev = periodOf('mes', shiftPeriod('mes', date, back === 'mes' ? -1 : -12)), partial = cur.from <= now && now < cur.to;
  if (!partial) return { cur, prev, partial };
  const same = prev.from.slice(0, 8) + now.slice(8);
  return { cur: { from: cur.from, to: now }, prev: { from: prev.from, to: same < prev.to ? same : prev.to }, partial };
}
/** Diferencias por categoría, de mayor a menor cambio. @param {Move[]} list @param {string} type @param {{ from: string, to: string }} cur @param {{ from: string, to: string }} prev */
export function compare(list, type, cur, prev) {
  const [a, b] = [cur, prev].map((p) => new Map(byCategory(within(list, p), type).map((x) => [x.category, x.amount])));
  return [...new Set([...a.keys(), ...b.keys()])].map((category) => { const now = a.get(category) ?? 0, before = b.get(category) ?? 0; return { category, now, before, diff: now - before }; })
    .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff) || y.now - x.now || ((x.category ?? '') < (y.category ?? '') ? -1 : 1));
}
/** Tope del eje: 1, 2 o 5 por una potencia de diez, para que las marcas sean redondas. @param {number} max céntimos */
export function niceMax(max) {
  if (max <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(max));
  return /** @type {number} */ ([1, 2, 4, 5, 10].map((k) => k * p).find((v) => v >= max));
}
/** Cambio en tanto por ciento, o null si antes no había nada. @param {number} now @param {number} before */
export const change = (now, before) => (before ? Math.round(((now - before) * 100) / before) : null);
