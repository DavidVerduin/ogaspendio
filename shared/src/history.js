/** Histórico por grupos: lo que se hizo de una vez se lee, y se deshace, de una vez. Lo usan el servidor y el dispositivo. */
import { deviceOf, msOf } from './hlc.js';

/** @typedef {import('./ops.js').Op} Op */
/** @typedef {import('./ops.js').Conflict} Conflict */
/** @typedef {{ opId: string, entity: string, entityId: string } & Conflict} Clashed */
/**
 * @typedef {object} Item
 * @property {string} group
 * @property {string} stamp la de su último cambio: sirve para ordenar
 * @property {number} at
 * @property {string} device
 * @property {number} count operaciones del grupo
 * @property {Op[]} ops las primeras, para describirlo
 * @property {string | null} undoes grupo que deshace
 * @property {Clashed[]} conflicts
 * @property {'pending' | 'synced' | 'rejected'} status
 * @property {number} [seq]
 */
export const SAMPLE = 5;

/** ¿Merece un aviso? El orden de las categorías o el tema no. @param {Pick<Op, 'entity'>} op @param {Conflict} c */
export const worthTelling = (op, c) => op.entity !== 'prefs' && c.field !== 'order' && c.field !== 'archived';

/**
 * @param {{ op: Op, conflicts?: Conflict[] | null }[]} list operaciones de un mismo grupo, en orden
 * @param {string | null} undoes @param {Item['status']} [status] @returns {Item}
 */
export function summarize(list, undoes, status = 'synced') {
  const stamp = list.reduce((a, x) => (x.op.stamp > a ? x.op.stamp : a), '');
  return {
    group: list[0].op.group, stamp, at: msOf(stamp), device: deviceOf(stamp), count: list.length, ops: list.slice(0, SAMPLE).map((x) => x.op), undoes, status,
    conflicts: list.flatMap(({ op, conflicts }) => (conflicts ?? []).filter((c) => worthTelling(op, c)).map((c) => ({ ...c, opId: op.id, entity: op.entity, entityId: op.entityId }))),
  };
}
/** Une lo del servidor y lo del dispositivo, sin repetir y de más reciente a más antiguo. @param {Item[]} server @param {Item[]} local */
export function mergeItems(server, local) {
  const by = new Map(local.map((x) => [x.group, x]));
  for (const x of server) by.set(x.group, x);
  return [...by.values()].sort((a, b) => (a.stamp < b.stamp ? 1 : -1));
}
/** Grupos que están deshechos ahora mismo. Si lo que deshizo un cambio se deshizo a su vez, vuelve a estar en pie. @param {Item[]} items @returns {Set<string>} */
export function undoneGroups(items) {
  /** @type {Set<string>} */
  const out = new Set();
  for (const x of [...items].sort((a, b) => (a.stamp < b.stamp ? 1 : -1))) if (x.undoes && x.status !== 'rejected' && !out.has(x.group)) out.add(x.undoes);
  return out;
}
/** Lo que se perdió en un conflicto y lo que quedó. @param {Conflict} c */
export const lostAndKept = (c) => (c.winner === 'op' ? { lost: c.current, kept: c.op } : { lost: c.op, kept: c.current });
/** Convierte operaciones en cambios para volver a intentarlos. @param {Op[]} ops @returns {import('../client/engine.js').Change[]} */
export const toChanges = (ops) => ops.map((o) => (o.kind === 'create' ? { do: 'create', entity: o.entity, id: o.entityId, fields: o.after } : o.kind === 'edit' ? { do: 'edit', id: o.entityId, changes: o.after } : { do: o.kind, id: o.entityId }));
