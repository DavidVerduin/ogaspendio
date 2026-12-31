/**
 * Paso de la versión 1 a la 2 del formato: la categoría única de un movimiento pasa a ser una lista de tags.
 * Lo usan la migración del servidor y la del dispositivo, así que los dos llegan al mismo sitio. Son funciones puras y
 * repetirlas no cambia nada. Convertir y aplicar da lo mismo que aplicar y convertir: el histórico antiguo sigue valiendo.
 */
import { OP_VERSION } from './ops.js';

/** @typedef {import('./ops.js').Op} Op */
/** @typedef {import('./ops.js').Rec} Rec */
/** @typedef {import('./ops.js').Conflict} Conflict */

const list = (/** @type {any} */ v) => (v === null || v === undefined ? [] : [v]), same = (/** @type {any} */ v) => v;
/** Cómo se llama ahora el campo `category` de cada dato, y cómo se convierte su valor. @type {Record<string, { to: string, value: (v: any) => any }>} */
const FIELD = { movement: { to: 'tags', value: list }, rule: { to: 'tags', value: list }, budget: { to: 'tag', value: same } };
const entityOf = (/** @type {string} */ e) => (e === 'category' ? 'tag' : e);

/** Cambia el nombre de `category` sin alterar el orden de los demás. @param {string} entity @param {Record<string, any>} o @param {(v: any) => any} [value] */
function rename(entity, o, value = same) {
  const f = FIELD[entity];
  return f && Object.hasOwn(o, 'category') ? Object.fromEntries(Object.entries(o).map(([k, v]) => (k === 'category' ? [f.to, value(v)] : [k, v]))) : o;
}
/** @param {Op} op @returns {Op} */
export function upgradeOp(op) {
  if (op.v !== 1) return op;
  const value = FIELD[op.entity]?.value;
  return { ...op, v: OP_VERSION, entity: entityOf(op.entity), before: rename(op.entity, op.before, value), after: rename(op.entity, op.after, value), base: rename(op.entity, op.base) };
}
/** @param {Rec} r @returns {Rec} */
export const upgradeRec = (r) => ({ ...r, entity: entityOf(r.entity), fields: rename(r.entity, r.fields, FIELD[r.entity]?.value), stamps: rename(r.entity, r.stamps) });
/** Los choques anotados junto a una operación. @param {string} entity la de su operación @param {Conflict[]} conflicts @returns {Conflict[]} */
export const upgradeConflicts = (entity, conflicts) => conflicts.map((c) => { const f = FIELD[entity]; return f && c.field === 'category' ? { ...c, field: f.to, op: f.value(c.op), current: f.value(c.current) } : c; });
