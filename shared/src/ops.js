/**
 * Motor de operaciones. Todo cambio de datos es una operación con inversa; aquí se aplica, se invierte y se fusiona.
 *
 * Un registro se obtiene aplicando sus operaciones en CUALQUIER orden y las veces que sea: el resultado no cambia.
 * Para eso cada campo guarda la marca de su último cambio y gana la mayor. Son funciones puras: no modifican lo que reciben.
 */
import { deviceOf, msOf, parseStamp, RULE_DEVICE } from './hlc.js';
import { ID, SCHEMA } from './schema.js';

/** La 2 cambia la categoría única por una lista de tags. Lo de la 1 se convierte en `upgrade.js`. */
export const OP_VERSION = 2;
export const MAX_GROUP = 20_000;

/** @typedef {'create' | 'edit' | 'delete' | 'restore'} Kind */
/**
 * @typedef {object} Op
 * @property {string} id
 * @property {number} v versión del formato
 * @property {string} group cambios que van juntos: se aplican, se rechazan y se deshacen a la vez
 * @property {Kind} kind
 * @property {string} entity
 * @property {string} entityId
 * @property {Record<string, any>} before
 * @property {Record<string, any>} after
 * @property {Record<string, string>} base marca que tenía cada campo cuando se hizo el cambio: permite detectar conflictos
 * @property {Record<string, string>} [seen] al borrar, lo último que se había visto de cada dispositivo
 * @property {string} stamp
 * @property {string | null} undoes operación que deshace
 */
/**
 * @typedef {object} Rec
 * @property {string} id
 * @property {string} entity
 * @property {boolean} created
 * @property {Record<string, any>} fields
 * @property {Record<string, string>} stamps
 * @property {Record<string, string>} edits última edición de cada dispositivo
 * @property {{ value: boolean, stamp: string, seen: Record<string, string> } | null} del
 */
/** @typedef {{ field: string, winner: 'op' | 'current', op: any, current: any }} Conflict */

/** Dos valores iguales. Los únicos que no son simples son las listas de identificadores, y en ellas el orden cuenta. @param {any} a @param {any} b */
const same = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]));

/** @param {string} a @param {string | undefined} b */
const later = (a, b) => b === undefined || a > b;

/** Dos dispositivos pueden crear el mismo recurrente con valores distintos y la misma marca: debe ganar el mismo en todos. @param {any} a @param {any} b */
const tie = (a, b) => String(JSON.stringify(a)) > String(JSON.stringify(b));

/** @param {Rec | null | undefined} rec @param {Op} op @returns {Rec} */
export function applyOp(rec, op) {
  const r = rec ? { ...rec, fields: { ...rec.fields }, stamps: { ...rec.stamps }, edits: { ...rec.edits } }
    : { id: op.entityId, entity: op.entity, created: false, fields: {}, stamps: {}, edits: {}, del: null };
  if (op.kind === 'create') r.created = true;
  if (op.kind === 'create' || op.kind === 'edit') {
    for (const [k, v] of Object.entries(op.after)) if (later(op.stamp, r.stamps[k]) || (op.stamp === r.stamps[k] && tie(v, r.fields[k]))) { r.fields[k] = v; r.stamps[k] = op.stamp; }
    const d = deviceOf(op.stamp);
    if (later(op.stamp, r.edits[d])) r.edits[d] = op.stamp;
  }
  if (op.kind !== 'edit' && later(op.stamp, r.del?.stamp)) r.del = { value: op.kind === 'delete', stamp: op.stamp, seen: op.seen ?? {} };
  return r;
}

/**
 * Un dato borrado sigue vivo si alguien lo había editado sin que quien lo borró lo supiera: con dinero, mejor conservar.
 * @param {Rec | null | undefined} r
 */
export function isAlive(r) {
  if (!r?.created) return false;
  if (!r.del?.value) return true;
  const { seen } = r.del;
  return Object.entries(r.edits).some(([d, s]) => later(s, seen[d]));
}
/** Lo que se enseña: los campos, o null si no existe. @param {Rec | null | undefined} r @returns {any} */
export const view = (r) => (r && isAlive(r) ? { id: r.id, ...r.fields } : null);

/** @param {{ id: string, group: string, stamp: string, undoes?: string | null }} m */
const meta = (m) => ({ id: m.id, v: OP_VERSION, group: m.group, stamp: m.stamp, undoes: m.undoes ?? null });
/** @typedef {{ id: string, group: string, stamp: string, undoes?: string | null }} Meta */

/** @param {string} entity @param {string} entityId @param {Record<string, any>} fields @param {Meta} m @returns {Op} */
export const createOp = (entity, entityId, fields, m) => ({ ...meta(m), kind: 'create', entity, entityId, before: {}, after: { ...fields }, base: {} });

/** Solo recoge los campos que cambian. Devuelve null si no cambia nada. @param {Rec} rec @param {Record<string, any>} changes @param {Meta} m @returns {Op | null} */
export function editOp(rec, changes, m) {
  /** @type {Op} */
  const op = { ...meta(m), kind: 'edit', entity: rec.entity, entityId: rec.id, before: {}, after: {}, base: {} };
  for (const [k, v] of Object.entries(changes)) {
    const old = rec.fields[k] ?? null;
    if (same(old, v)) continue;
    op.before[k] = old; op.after[k] = v;
    if (rec.stamps[k]) op.base[k] = rec.stamps[k];
  }
  return Object.keys(op.after).length ? op : null;
}
/** @param {Rec} rec @param {Meta} m @returns {Op} */
export const deleteOp = (rec, m) => ({ ...meta(m), kind: 'delete', entity: rec.entity, entityId: rec.id, before: {}, after: {}, base: {}, seen: { ...rec.edits } });
/** @param {Rec} rec @param {Meta} m @returns {Op} */
export const restoreOp = (rec, m) => ({ ...meta(m), kind: 'restore', entity: rec.entity, entityId: rec.id, before: {}, after: {}, base: {} });

/**
 * Inversa de una operación sobre el estado actual. `clash` son los campos que alguien cambió después:
 * deshacer los pisaría, así que quien llama debe preguntar antes. `op` es null si ya no hay nada que deshacer.
 * @param {Op} op @param {Rec} rec @param {Meta} m
 * @returns {{ op: Op | null, clash: { field: string, current: any, target: any }[] }}
 */
export function invert(op, rec, m) {
  const mark = { ...m, undoes: op.id };
  if (op.kind === 'edit') {
    const clash = Object.keys(op.after).filter((k) => rec.stamps[k] !== op.stamp && !same(rec.fields[k], op.after[k]) && !same(rec.fields[k], op.before[k]))
      .map((k) => ({ field: k, current: rec.fields[k], target: op.before[k] }));
    return { op: isAlive(rec) ? editOp(rec, op.before, mark) : null, clash };
  }
  const undo = op.kind === 'delete' ? (isAlive(rec) ? null : restoreOp(rec, mark)) : isAlive(rec) ? deleteOp(rec, mark) : null;
  return { op: undo, clash: [] };
}

/**
 * Cambios hechos a la vez en dos sitios. Se llama justo antes de aplicar `op` sobre `rec`.
 * @param {Rec | null | undefined} rec @param {Op} op @returns {Conflict[]}
 */
export function conflictsOf(rec, op) {
  if (!rec) return [];
  /** @type {Conflict[]} */
  const out = [];
  const me = deviceOf(op.stamp);
  if (op.kind === 'edit') for (const [k, v] of Object.entries(op.after)) {
    const cur = rec.stamps[k];
    if (cur && cur !== op.base[k] && deviceOf(cur) !== me && !same(rec.fields[k], v)) out.push({ field: k, winner: later(op.stamp, cur) ? 'op' : 'current', op: v, current: rec.fields[k] });
  }
  const alive = isAlive(rec), after = isAlive(applyOp(rec, op));
  if (op.kind === 'edit' && !alive && after) out.push({ field: '$deleted', winner: 'op', op: false, current: true });
  if (op.kind === 'delete' && after) out.push({ field: '$deleted', winner: 'current', op: true, current: false });
  return out;
}

/** @param {unknown} o @returns {o is Record<string, unknown>} */
const plain = (o) => typeof o === 'object' && o !== null && !Array.isArray(o);
/** @param {unknown} o @param {(k: string) => boolean} key */
const stampMap = (o, key) => plain(o) && Object.keys(o).length <= 200 && Object.entries(o).every(([k, v]) => key(k) && parseStamp(v));

/** Comprueba la forma y los valores de una operación que llega de fuera. Devuelve el motivo del rechazo o null. @param {any} op @returns {string | null} */
export function validateOp(op) {
  if (!plain(op)) return 'Operación no válida';
  if (op.v !== OP_VERSION) return 'Versión de operación desconocida: actualiza la aplicación';
  for (const k of ['id', 'group', 'entityId']) if (typeof op[k] !== 'string' || !ID.test(String(op[k]))) return `${k} no válido`;
  if (op.undoes !== null && (typeof op.undoes !== 'string' || !ID.test(op.undoes))) return 'undoes no válido';
  if (!parseStamp(op.stamp)) return 'Marca de tiempo no válida';
  const s = Object.hasOwn(SCHEMA, String(op.entity)) ? SCHEMA[String(op.entity)] : null;
  if (!s) return 'Tipo de dato desconocido';
  const { before, after } = op;
  if (!plain(before) || !plain(after)) return 'Faltan los valores';
  /** @param {string} k */
  const known = (k) => Object.hasOwn(s.fields, k);
  if (!stampMap(op.base, known)) return 'base no válida';
  if (op.seen !== undefined && !stampMap(op.seen, () => true)) return 'seen no válido';
  for (const [k, v] of Object.entries(after)) if (!known(k) || !(s.fields[k](v) || (v === null && op.kind === 'edit' && !s.required.includes(k)))) return `Valor no válido en ${k}`;
  switch (op.kind) {
    case 'create': return s.required.every((k) => Object.hasOwn(after, k)) ? null : 'Faltan campos obligatorios';
    case 'edit': {
      const a = Object.keys(after), b = Object.keys(before);
      if (!a.length || a.length !== b.length || !b.every((k) => a.includes(k))) return 'Los campos de antes y después no coinciden';
      for (const [k, v] of Object.entries(before)) if (v !== null && !s.fields[k](v)) return `Valor anterior no válido en ${k}`;
      return null;
    }
    case 'delete': return op.seen === undefined ? 'Falta seen' : Object.keys(after).length ? 'Sobran valores' : null;
    case 'restore': return Object.keys(after).length ? 'Sobran valores' : null;
    default: return 'Tipo de operación desconocido';
  }
}

/**
 * Rehace las marcas de operaciones que aún no se han enviado, cuando el reloj del equipo iba adelantado.
 * Conserva el orden y las referencias entre ellas.
 * @param {Op[]} ops en orden @param {() => string} next @returns {Op[]}
 */
export function restamp(ops, next) {
  /** @type {Map<string, string>} */
  const map = new Map();
  const fix = (/** @type {Record<string, string>} */ o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, map.get(v) ?? v]));
  return ops.map((op) => {
    if (deviceOf(op.stamp) === RULE_DEVICE) return op; // su marca es fija
    const stamp = next();
    map.set(op.stamp, stamp);
    return { ...op, stamp, base: fix(op.base), ...(op.seen ? { seen: fix(op.seen) } : {}) };
  });
}
/** @param {Op} op */
export const timeOf = (op) => msOf(op.stamp);
