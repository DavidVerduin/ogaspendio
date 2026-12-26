/** Con qué empieza una cuenta nueva. Los identificadores son fijos y lo crea el servidor: dos dispositivos no lo duplican. */
import { stampOf } from './hlc.js';
import { createOp } from './ops.js';
import { PREFS_ID } from './schema.js';

export const SERVER_DEVICE = 'servidor0';
export const DEFAULT_ACCOUNT = 'cuenta-efectivo';
const EXPENSE = [
  ['supermercado', 'Supermercado', 'shopping-cart', '#2e9e6b'], ['restaurantes', 'Restaurantes', 'utensils', '#e8703a'], ['casa', 'Casa', 'house', '#4a7fd6'],
  ['transporte', 'Transporte', 'bus', '#e0a526'], ['coche', 'Coche', 'car', '#7a6ad8'], ['salud', 'Salud', 'heart-pulse', '#d9506b'], ['ocio', 'Ocio', 'clapperboard', '#b553c4'],
  ['ropa', 'Ropa', 'shirt', '#2ba5b5'], ['facturas', 'Facturas', 'receipt', '#8a6d4f'], ['regalos', 'Regalos', 'gift', '#e2679f'], ['mascotas', 'Mascotas', 'paw-print', '#9a8b2f'], ['otros', 'Otros', 'shapes', '#6f7c86'],
];
const INCOME = [['nomina', 'Nómina', 'briefcase', '#2e9e6b'], ['ahorros', 'Ahorros', 'piggy-bank', '#e0a526'], ['otros-ingresos', 'Otros ingresos', 'coins', '#4a7fd6']];

/** @param {number} ms @param {() => string} newId @returns {import('./ops.js').Op[]} */
export function seedOps(ms, newId) {
  const group = newId(); let n = 0;
  /** @param {string} entity @param {string} id @param {Record<string, any>} fields */
  const op = (entity, id, fields) => createOp(entity, id, fields, { id: newId(), group, stamp: stampOf(ms, n++, SERVER_DEVICE) });
  const cats = (/** @type {string[][]} */ l, /** @type {string} */ kind) => l.map(([id, name, icon, color], order) => op('category', `cat-${id}`, { name, kind, icon, color, order, archived: false }));
  return [
    op('prefs', PREFS_ID, { theme: 'auto' }),
    op('account', DEFAULT_ACCOUNT, { name: 'Efectivo', icon: 'wallet', color: '#2e9e6b', initial: 0, order: 0, archived: false }),
    op('account', 'cuenta-tarjeta', { name: 'Tarjeta', icon: 'credit-card', color: '#4a7fd6', initial: 0, order: 1, archived: false }),
    ...cats(EXPENSE, 'expense'), ...cats(INCOME, 'income'),
  ];
}
