/** Periodos y totales. Todo en céntimos enteros y calculado al momento a partir de los movimientos. */
import { addDays, daysBetween, format } from './dates.js';

/** @typedef {'dia' | 'semana' | 'mes' | 'anio'} PeriodKind */
/** @typedef {{ type: string, amount: number, date: string, tags?: string[] | null, account?: string, toAccount?: string | null, at?: number }} Move */
export const PERIODS = /** @type {const} */ (['dia', 'semana', 'mes', 'anio']);
const pad = (/** @type {number} */ n, w = 2) => String(n).padStart(w, '0');
const parts = (/** @type {string} */ d) => d.split('-').map(Number);

/** Primer y último día, ambos incluidos. La semana empieza en lunes. @param {PeriodKind} kind @param {string} date */
export function periodOf(kind, date) {
  const [y, m] = parts(date);
  if (kind === 'dia') return { from: date, to: date };
  if (kind === 'semana') { const from = addDays(date, -((daysBetween('1970-01-05', date) % 7 + 7) % 7)); return { from, to: addDays(from, 6) }; }
  if (kind === 'anio') return { from: `${pad(y, 4)}-01-01`, to: `${pad(y, 4)}-12-31` };
  return { from: `${pad(y, 4)}-${pad(m)}-01`, to: addDays(`${m === 12 ? pad(y + 1, 4) : pad(y, 4)}-${pad(m === 12 ? 1 : m + 1)}-01`, -1) };
}
/** Primer día del periodo que está `n` más allá. @param {PeriodKind} kind @param {string} date @param {number} n */
export function shiftPeriod(kind, date, n) {
  const { from } = periodOf(kind, date);
  if (kind === 'dia' || kind === 'semana') return addDays(from, n * (kind === 'dia' ? 1 : 7));
  const [y, m] = parts(from), k = y * 12 + (m - 1) + n * (kind === 'mes' ? 1 : 12);
  return `${pad(Math.floor(k / 12), 4)}-${pad((k % 12) + 1)}-01`;
}
/** «Diciembre», «Enero de 2025», «21 – 27 dic», «2026». @param {PeriodKind} kind @param {string} date @param {string} now */
export function periodName(kind, date, now) {
  const { from, to } = periodOf(kind, date), other = to.slice(0, 4) !== now.slice(0, 4), year = other ? /** @type {const} */ ({ year: 'numeric' }) : {};
  if (kind === 'anio') return from.slice(0, 4);
  if (kind === 'semana') return `${format(from, from.slice(0, 7) === to.slice(0, 7) ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${format(to, { day: 'numeric', month: 'short', ...year })}`;
  const s = kind === 'mes' ? format(from, { month: 'long', ...year }) : from === now ? 'Hoy' : from === addDays(now, -1) ? 'Ayer' : format(from, { weekday: 'short', day: 'numeric', month: 'short', ...year });
  return s[0].toUpperCase() + s.slice(1);
}

/** @template {Move} T @param {T[]} list @param {{ from: string, to: string }} p @returns {T[]} */
export const within = (list, p) => list.filter((m) => m.date >= p.from && m.date <= p.to);
/** De más reciente a más antiguo. @template {Move & { id: string }} T @param {T[]} list @returns {T[]} */
export const newest = (list) => [...list].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : (b.at ?? 0) - (a.at ?? 0) || (a.id < b.id ? 1 : -1)));
/** Lo que un movimiento suma o resta al total. Una transferencia no cambia nada. @param {Move} m */
export const effect = (m) => (m.type === 'income' ? m.amount : m.type === 'expense' ? -m.amount : 0);

/** Lo que un movimiento suma o resta a una cuenta concreta. Una transferencia sale de una y entra en otra. @param {Move} m @param {string} account */
export const effectOn = (m, account) => (m.type === 'transfer' ? (m.toAccount === account ? m.amount : 0) - (m.account === account ? m.amount : 0) : m.account === account ? effect(m) : 0);
/** Saldo de cada cuenta hasta un día, incluido. @param {Move[]} list @param {{ id: string, initial?: number }[]} accounts @param {string} until @returns {Map<string, number>} */
export function balances(list, accounts, until) {
  const out = new Map(accounts.map((a) => [a.id, a.initial ?? 0]));
  for (const m of list) if (m.date <= until) for (const id of new Set([m.account, m.type === 'transfer' ? m.toAccount : null])) if (id && out.has(id)) out.set(id, /** @type {number} */ (out.get(id)) + effectOn(m, id));
  return out;
}

/** @param {Move[]} list */
export function totals(list) {
  let income = 0, expense = 0;
  for (const m of list) if (m.type === 'income') income += m.amount; else if (m.type === 'expense') expense += m.amount;
  return { income, expense, net: income - expense };
}
/** @param {{ tags?: string[] | null }} m @returns {string[]} */
export const tagsOf = (m) => m.tags ?? [];
/**
 * Suma por tag, de mayor a menor. Un movimiento con varios cuenta entero en cada uno, así que estas sumas pueden pasar del total: para él está `totals`.
 * @param {Move[]} list @param {string} type @returns {{ tag: string | null, amount: number, count: number }[]}
 */
export function byTag(list, type) {
  /** @type {Map<string | null, { tag: string | null, amount: number, count: number }>} */
  const by = new Map();
  for (const m of list) if (m.type === type) for (const k of tagsOf(m).length ? tagsOf(m) : [null]) { const x = by.get(k) ?? { tag: k, amount: 0, count: 0 }; x.amount += m.amount; x.count++; by.set(k, x); }
  return [...by.values()].sort((a, b) => b.amount - a.amount || ((a.tag ?? '') < (b.tag ?? '') ? -1 : 1));
}
/** Dinero en todas las cuentas hasta un día, incluido. @param {Move[]} list @param {{ initial?: number }[]} accounts @param {string} until */
export const balance = (list, accounts, until) => list.reduce((a, m) => (m.date <= until ? a + effect(m) : a), accounts.reduce((a, x) => a + (x.initial ?? 0), 0));
/** Por días, de más reciente a más antiguo. @template {Move & { id: string }} T @param {T[]} list */
export function byDay(list) {
  /** @type {{ date: string, net: number, items: T[] }[]} */
  const out = [];
  for (const m of newest(list)) { let d = out.at(-1); if (d?.date !== m.date) out.push((d = { date: m.date, net: 0, items: [] })); /** @type {any} */ (d).items.push(m); /** @type {any} */ (d).net += effect(m); }
  return out;
}
/** Porcentajes enteros que suman 100 (o 0 si no hay nada). @param {number[]} values */
export function percents(values) {
  const sum = values.reduce((a, b) => a + b, 0);
  if (!sum) return values.map(() => 0);
  const raw = values.map((v) => (v * 100) / sum), out = raw.map(Math.floor), left = 100 - out.reduce((a, b) => a + b, 0);
  raw.map((v, i) => ({ i, r: v - out[i] })).sort((a, b) => b.r - a.r || a.i - b.i).slice(0, left).forEach(({ i }) => { out[i]++; });
  return out;
}
/** Qué parte del total es cada valor. Si se solapan (movimientos con varios tags), cada uno va por su cuenta y juntos pasan de 100. @param {number[]} values @param {number} total */
export const sharesOf = (values, total) => (values.reduce((a, b) => a + b, 0) === total ? percents(values) : values.map((v) => Math.round((v * 100) / total)));
/**
 * Porciones del dónut: como mucho `max`; el resto se junta al final. `start` y `size` van de 0 a 1.
 * @template {{ amount: number }} T @param {T[]} list @param {number} [max]
 */
export function slices(list, max = 7) {
  const sum = list.reduce((a, x) => a + x.amount, 0), head = list.length > max ? list.slice(0, max - 1) : list, rest = list.slice(head.length).reduce((a, x) => a + x.amount, 0);
  let start = 0;
  return [...head.map((item) => ({ item: /** @type {T | null} */ (item), amount: item.amount })), ...(rest ? [{ item: null, amount: rest }] : [])].map((x) => { const s = { ...x, start, size: x.amount / sum }; start += s.size; return s; });
}
