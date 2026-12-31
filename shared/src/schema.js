/** Qué datos existen y qué valores admite cada campo. Lo usan el navegador y el servidor. */

/** @param {unknown} v */
export function isDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= '1970-01-01' && v <= '2199-12-31';
}
export const MAX_AMOUNT = 1e11; // mil millones de euros, en céntimos
export const ID = /^[A-Za-z0-9_-]{4,64}$/;

/** @typedef {(v: unknown) => boolean} Check */
/** @type {(min: number, max: number) => Check} */
const int = (min, max) => (v) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
/** @type {(min: number, max: number) => Check} */
const text = (min, max) => (v) => typeof v === 'string' && v.trim().length >= min && v.length <= max;
/** @type {(...l: unknown[]) => Check} */
const one = (...l) => (v) => l.includes(v);
/** @type {(c: Check) => Check} */
const maybe = (c) => (v) => v === null || c(v);
const bool = one(true, false), color = (/** @type {unknown} */ v) => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v), icon = (/** @type {unknown} */ v) => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v);
const ref = (/** @type {unknown} */ v) => typeof v === 'string' && ID.test(v);
/** «grupo/gasto» de Ogacount. @type {Check} */
const link = (v) => typeof v === 'string' && /^[\w-]{1,64}\/[\w-]{1,64}$/.test(v);
/** @type {Check} */
const groups = (v) => Array.isArray(v) && v.length <= 200 && v.every((x) => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)) && new Set(v).size === v.length;
/** Nombres cortos sin repetir. @type {Check} */
const names = (v) => Array.isArray(v) && v.length <= 50 && v.every((x) => typeof x === 'string' && /^[a-z-]{1,30}$/.test(x)) && new Set(v).size === v.length;
export const MAX_TAGS = 20;
/** Sin repetir. El primero da el icono y el color. @type {Check} */
const refs = (v) => Array.isArray(v) && v.length <= MAX_TAGS && v.every(ref) && new Set(v).size === v.length;

/**
 * `fields`: comprobación de cada campo. `required`: los que hacen falta para crear. `refs`: a qué dato apunta cada campo, o cada uno de su lista.
 * @type {Record<string, { fields: Record<string, Check>, required: string[], refs: Record<string, string> }>}
 */
export const SCHEMA = {
  // `shared` y `whole`: repartido con Ogacount. Qué gasto es allí y cuánto suma en total; `amount` es solo mi parte.
  movement: {
    fields: { type: one('expense', 'income', 'transfer'), amount: int(1, MAX_AMOUNT), date: isDate, at: int(0, 1e14), tags: refs, account: ref, toAccount: maybe(ref), note: text(0, 300), rule: maybe(ref), shared: maybe(link), whole: maybe(int(1, MAX_AMOUNT)) },
    required: ['type', 'amount', 'date', 'account'], refs: { tags: 'tag', account: 'account', toAccount: 'account', rule: 'rule' },
  },
  // Qué se repite y cuándo. `from`: no se apunta nada anterior, para que cambiar el calendario o reanudar no rellene el pasado.
  rule: {
    fields: { type: one('expense', 'income', 'transfer'), amount: int(1, MAX_AMOUNT), tags: refs, account: ref, toAccount: maybe(ref), note: text(0, 300), start: isDate, unit: one('dia', 'semana', 'mes', 'anio'), every: int(1, 99), from: maybe(isDate), end: maybe(isDate), paused: bool },
    required: ['type', 'amount', 'account', 'start', 'unit', 'every'], refs: { tags: 'tag', account: 'account', toAccount: 'account' },
  },
  tag: {
    fields: { name: text(1, 40), kind: one('expense', 'income'), icon, color, order: int(0, 1e6), archived: bool },
    required: ['name', 'kind', 'icon', 'color'], refs: {},
  },
  account: {
    fields: { name: text(1, 40), icon, color, initial: int(-MAX_AMOUNT, MAX_AMOUNT), order: int(0, 1e6), archived: bool },
    required: ['name', 'icon', 'color'], refs: {},
  },
  // Límite de gasto al mes. Uno por tag, con identificador fijo (`budgetId`).
  budget: { fields: { tag: ref, amount: int(1, MAX_AMOUNT) }, required: ['tag', 'amount'], refs: { tag: 'tag' } },
  // Uno por usuario, con identificador fijo (PREFS_ID): así el tema elegido llega a todos sus dispositivos. `usage`: medición de uso, activa salvo que valga false. `tours`: tutoriales ya vistos o rechazados. `tutorial`: el antiguo, de una sola ventana; se admite por los cambios ya guardados. `oga…`: a qué cuenta va lo que llega de Ogacount, desde qué fecha y qué grupos no se traen.
  prefs: { fields: { theme: text(1, 20), usage: bool, tutorial: bool, tours: names, ogaAccount: ref, ogaSince: isDate, ogaOff: groups }, required: [], refs: { ogaAccount: 'account' } },
};
export const PREFS_ID = 'preferencias';
