/**
 * Gastos recurrentes. Una regla dice qué se repite y cuándo; cada vez que toca se crea un movimiento normal.
 *
 * Dos dispositivos sin red pueden crear el mismo. Para que no se duplique, su identificador sale de la regla y la fecha,
 * y su marca de tiempo es fija y antigua: así, crearlo tarde nunca pisa lo que ya se haya corregido ni resucita lo borrado.
 */
import { addDays } from './dates.js';
import { RULE_DEVICE, stampOf } from './hlc.js';

/** @typedef {'dia' | 'semana' | 'mes' | 'anio'} Unit */
/** @typedef {{ id: string, type: string, amount: number, category?: string | null, account: string, toAccount?: string | null, note?: string | null, start: string, unit: Unit, every: number, from?: string | null, end?: string | null, paused?: boolean | null }} Rule */
/** Tope de repeticiones que se miran de una regla: más de diez años a diario. */
const MAX = 4000;

/** La repetición número `k`. El día 31 pasa al último día del mes, sin perder el 31 en los siguientes. @param {Rule} r @param {number} k */
function nth(r, k) {
  const n = k * r.every;
  if (r.unit === 'dia' || r.unit === 'semana') return addDays(r.start, n * (r.unit === 'dia' ? 1 : 7));
  const [y, m, d] = r.start.split('-').map(Number), months = y * 12 + m - 1 + n * (r.unit === 'mes' ? 1 : 12), year = Math.floor(months / 12), month = months % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
/** Fechas que tocan hasta un día, incluido. @param {Rule} r @param {string} until */
export function datesUntil(r, until) {
  const out = [], limit = r.end && r.end < until ? r.end : until;
  for (let k = 0; k < MAX; k++) { const d = nth(r, k); if (d > limit) break; if (!r.from || d >= r.from) out.push(d); }
  return out;
}
/** La primera fecha posterior a un día, o null si ya terminó. @param {Rule} r @param {string} after */
export function nextDate(r, after) {
  for (let k = 0; k < MAX; k++) { const d = nth(r, k); if (r.end && d > r.end) return null; if (d > after && (!r.from || d >= r.from)) return d; }
  return null;
}
/** @param {string} rule @param {string} date */
export const repeatId = (rule, date) => `rec-${rule}-${date}`;
const dayBefore = (/** @type {string} */ date) => Math.max(0, Date.parse(date + 'T00:00:00Z') - 864e5);
/** Igual en todos los dispositivos, y anterior a cualquier cambio que se le pueda hacer. @param {string} date */
export const repeatStamp = (date) => stampOf(dayBefore(date), 0, RULE_DEVICE);
/** El movimiento que corresponde a una fecha. @param {Rule} r @param {string} date */
export const repeatFields = (r, date) => ({ type: r.type, amount: r.amount, date, at: dayBefore(date), category: r.category ?? null, account: r.account, toAccount: r.toAccount ?? null, note: r.note ?? '', rule: r.id });
/** Lo que falta por apuntar. `known` dice si ya existió, aunque se borrara. @param {Rule[]} rules @param {string} today @param {(id: string) => boolean} known */
export const pendingRepeats = (rules, today, known) => rules.filter((r) => !r.paused).flatMap((r) => datesUntil(r, today).filter((d) => !known(repeatId(r.id, d))).map((date) => ({ do: /** @type {const} */ ('repeat'), rule: r.id, date })));
/** ¿Es una operación creada por una regla, tal como la crearía cualquier dispositivo? @param {import('./ops.js').Op} op */
export const isRepeat = (op) => op.kind === 'create' && op.entity === 'movement' && typeof op.after.rule === 'string' && op.entityId === repeatId(op.after.rule, op.after.date) && op.stamp === repeatStamp(op.after.date);
/** «Cada mes», «Cada 2 semanas». @param {Unit} unit @param {number} every */
export const everyText = (unit, every) => { const [one, many] = { dia: ['día', 'días'], semana: ['semana', 'semanas'], mes: ['mes', 'meses'], anio: ['año', 'años'] }[unit]; return every === 1 ? `Cada ${one}` : `Cada ${every} ${many}`; };
