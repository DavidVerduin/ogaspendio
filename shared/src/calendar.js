/** Cuentas del calendario: una tira de semanas seguidas, sin saltos entre meses. */
import { addDays, daysBetween } from './dates.js';
import { periodOf, shiftPeriod } from './stats.js';

/** @typedef {{ start: string, rows: number }} Strip `start`: el lunes de la primera semana. */

/** Las semanas que hacen falta para que quepan los dos días. @param {string} from @param {string} to @returns {Strip} */
export function stripOf(from, to) { const start = periodOf('semana', from).from; return { start, rows: Math.floor(daysBetween(start, to) / 7) + 1 }; }
/** En qué semana de la tira está un día. @param {Strip} s @param {string} date */
export const rowOf = (s, date) => Math.floor(daysBetween(s.start, date) / 7);
/** Los siete días de una semana, desde el lunes. @param {Strip} s @param {number} row */
export const weekOf = (s, row) => Array.from({ length: 7 }, (_, i) => addDays(s.start, row * 7 + i));
/** De qué mes es una semana: el de su jueves, así que siempre tiene cuatro días o más de él. @param {Strip} s @param {number} row @returns {string} el día 1 */
export const monthAt = (s, row) => `${addDays(s.start, row * 7 + 3).slice(0, 7)}-01`;
/** Los meses que tocan esas semanas, enteros aunque asomen solo en parte: el nombre se coloca a lo largo de todas las suyas. @param {Strip} s @param {number} first @param {number} last */
export function monthsAt(s, first, last) {
  const out = [];
  for (let m = monthAt(s, first); m <= monthAt(s, last); m = shiftPeriod('mes', m, 1)) {
    let row = Math.max(0, rowOf(s, m)); while (monthAt(s, row) < m) row++;
    let end = row; while (end + 1 < s.rows && monthAt(s, end + 1) === m) end++;
    out.push({ month: m, row, rows: end - row + 1 });
  }
  return out;
}
/** El mismo día `n` meses más allá, o el último si ese mes es más corto. @param {string} date @param {number} n */
export function sameDay(date, n) { const { from, to } = periodOf('mes', shiftPeriod('mes', date, n)), d = from.slice(0, 8) + date.slice(8); return d > to ? to : d; }

/** Lo gastado, sumado por día (`cut` 10) o por mes (`cut` 7). @param {{ type: string, amount: number, date: string }[]} list @param {7 | 10} cut @returns {Map<string, number>} */
export function spentBy(list, cut) {
  const out = new Map();
  for (const m of list) if (m.type === 'expense') { const k = m.date.slice(0, cut); out.set(k, (out.get(k) ?? 0) + m.amount); }
  return out;
}
/**
 * Pasa importes a tamaños de 0 a 1. Se compara con lo habitual y no con el máximo, para que un solo pago enorme no deje todo lo demás sin verse.
 * La raíz hace que lo que crece en proporción sea la superficie, que es lo que se percibe. @param {Iterable<number>} amounts @returns {(amount: number) => number}
 */
export function scaleOf(amounts) {
  const l = [...amounts].filter((x) => x > 0).sort((a, b) => a - b), top = l[Math.floor((l.length - 1) * 0.9)] ?? 0;
  return (amount) => (amount > 0 && top ? Math.sqrt(Math.min(1, amount / top)) : 0);
}
