/**
 * Importar el fichero de movimientos de un banco. Conoce los de Revolut y los de ING, y admite cualquiera que tenga
 * columnas de fecha, descripción e importe. No aplica nada: propone una lista para que la persona elija.
 */
import { daysBetween } from './dates.js';
import { centsOf, dateOf, dayFirstOf, hash } from './exchange.js';
import { MAX_AMOUNT } from './schema.js';
import { plain } from './search.js';

/** @typedef {import('./stats.js').Move & { id: string, whole?: number | null }} Mine */
/** @typedef {'' | 'repetido' | 'propio' | 'borrado'} Doubt por qué se propone sin marcar: parece ya apuntado, es dinero que va de una cuenta propia a otra, o se importó y se borró */
/** @typedef {{ id: string, date: string, type: 'expense' | 'income', amount: number, note: string, doubt: Doubt, back: boolean }} Item `back`: se importó y se borró; al elegirlo se recupera */
/** @typedef {Partial<Pick<Item, 'date' | 'type' | 'amount' | 'note'> & { tags: string[] }>} Edit lo que la persona ha corregido antes de importar */

/** Nombres de cada columna, por orden de preferencia: la compra se apunta el día en que se hizo. */
const COLUMNS = {
  date: ['started date', 'fecha de inicio', 'fecha inicio', 'f. operacion', 'fecha operacion', 'fecha de operacion', 'f. valor', 'fecha valor', 'fecha de valor', 'fecha', 'date', 'completed date'],
  note: ['descripcion', 'description', 'concepto'], amount: ['importe', 'amount', 'cantidad'], more: ['comentario', 'comment'], fee: ['fee', 'comision', 'tarifa'], currency: ['currency', 'divisa', 'moneda'],
  state: ['state', 'estado'], type: ['type', 'tipo'], balance: ['saldo', 'balance'], group: ['categoria', 'category'], sub: ['subcategoria', 'subcategory'],
};
/** @typedef {keyof typeof COLUMNS} Column */
const NEAR = 3, OWN = /\b(traspasos?|top.?ups?|recargas?|exchange|cambio de divisa|pocket|bolsillo|hucha|savings?|cuenta naranja)\b/;
/** Sin la moneda entre paréntesis: «IMPORTE (€)» es «importe». @param {string} s */
const nameOf = (s) => plain(s).replace(/\s*\(.*\)$/, '').replace(/\s+/g, ' ');

/** Busca la cabecera: antes puede haber filas con los datos de la cuenta. @param {string[][]} rows */
function headOf(rows) {
  for (const [at, r] of rows.slice(0, 60).entries()) {
    const names = r.map(nameOf), col = /** @type {Record<Column, number>} */ (Object.fromEntries(Object.entries(COLUMNS).map(([k, l]) => [k, names.indexOf(l.find((n) => names.includes(n)) ?? '\0')])));
    if (col.date >= 0 && col.note >= 0 && col.amount >= 0) return { at, col, bank: names.some((n) => ['started date', 'fecha de inicio'].includes(n)) ? 'Revolut' : names.includes('f. valor') ? 'ING' : null };
  }
  return null;
}
/**
 * @param {string[][][]} sheets lo que devuelve `readSheets`
 * Lo que se borró tras importarlo no vuelve solo. Pero si no queda nada de este fichero es que se deshizo la importación, y entonces se propone como si fuera nuevo.
 * @param {{ movements: Mine[], state: (id: string) => 'alive' | 'deleted' | null }} o `state`: qué ha sido de lo que ya se importó
 */
export function planBank(sheets, { movements, state: stateOf }) {
  const found = sheets.map((rows) => ({ rows, head: headOf(rows) })).find((x) => x.head); if (!found?.head) throw new Error('No se reconoce este fichero. Hacen falta columnas de fecha, descripción e importe');
  const { at, col, bank } = found.head, body = found.rows.slice(at + 1), cell = (/** @type {string[]} */ r, /** @type {Column} */ k) => (r[col[k]] ?? '').trim(), dayFirst = dayFirstOf(body.map((r) => cell(r, 'date'))) ?? true;
  const out = { bank, items: /** @type {Item[]} */ ([]), already: 0, pending: 0, void: 0, foreign: 0, unread: 0 }, seen = new Map(), ids = new Set();
  for (const r of body) {
    if (r.filter(Boolean).length < 3) continue; // notas al pie y filas sueltas
    const day = dateOf(cell(r, 'date'), dayFirst), base = centsOf(cell(r, 'amount')), fee = Math.abs(centsOf(cell(r, 'fee') || '0') ?? 0), state = plain(cell(r, 'state')), money = plain(cell(r, 'currency'));
    if (!day || base === null) { out.unread++; continue; }
    if (money && !['eur', '€', 'euro', 'euros'].includes(money)) { out.foreign++; continue; }
    if (state && !state.startsWith('complet')) { if (state.startsWith('pend')) out.pending++; else out.void++; continue; } // lo pendiente aún puede cambiar de importe
    const cents = base - fee, note = [cell(r, 'note'), cell(r, 'more')].filter(Boolean).join(' · ').replace(/\s+/g, ' ').slice(0, 300); if (!cents) continue; if (Math.abs(cents) > MAX_AMOUNT) { out.unread++; continue; }
    // Con hora, la hora distingue dos compras iguales; sin ella, el saldo que quedó. Escrito siempre igual, venga de Excel o de CSV. La medianoche cuenta como sin hora: Excel no las distingue.
    const time = /\d{1,2}:\d{2}(:\d{2})?/.exec(cell(r, 'date'))?.[0].replace(/^0?0:00(:00)?$/, ''), key = [day, time || (centsOf(cell(r, 'balance')) ?? ''), cents, plain(note)].join('|'), n = seen.get(key) ?? 0, id = `bnk-${hash(key)}-${n}`; seen.set(key, n + 1);
    const was = stateOf(id); if (was === 'alive') { out.already++; ids.add(id); continue; }
    const about = plain([cell(r, 'type'), cell(r, 'group'), cell(r, 'sub'), note].join(' '));
    out.items.push({ id, date: day, type: cents < 0 ? 'expense' : 'income', amount: Math.abs(cents), note, doubt: OWN.test(about) || (bank !== 'Revolut' && /\brevolut\b/.test(about)) ? 'propio' : '', back: was === 'deleted' });
  }
  out.items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)); match(out.items, movements.filter((m) => !ids.has(m.id)));
  if (out.already) for (const x of out.items) if (x.back && !x.doubt) x.doubt = 'borrado';
  return out;
}
/**
 * Señala lo que parece ya apuntado a mano: mismo importe y sentido, con pocos días de diferencia. Cada movimiento de aquí vale para una sola fila.
 * De un gasto repartido se compara el total, que es lo que se pagó. @param {Item[]} items @param {Mine[]} movements
 */
function match(items, movements) {
  /** @type {Map<string, Mine[]>} */
  const by = new Map(); for (const m of movements) { const k = `${m.type}|${m.whole ?? m.amount}`; by.set(k, [...(by.get(k) ?? []), m]); }
  /** @type {{ item: Item, m: Mine, gap: number }[]} */
  const pairs = items.flatMap((item) => (by.get(`${item.type}|${item.amount}`) ?? []).map((m) => ({ item, m, gap: Math.abs(daysBetween(item.date, m.date)) })).filter((x) => x.gap <= NEAR)), used = new Set();
  for (const { item, m } of pairs.sort((a, b) => a.gap - b.gap)) if (!used.has(item) && !used.has(m)) { used.add(item).add(m); item.doubt = 'repetido'; }
}
/**
 * Movimientos nuevos, sin tags salvo que se les hayan puesto; lo que se recupera vuelve como estaba, con lo corregido. El identificador es siempre el del fichero: lo corregido tampoco se duplica al repetirlo.
 * El más antiguo primero, para que el orden dentro del día sea el del banco. @param {(Item & { edit?: Edit })[]} items @param {string} account @param {number} at @returns {import('../client/engine.js').Change[]}
 */
export const bankChanges = (items, account, at) => [...items].reverse().map(({ id, doubt: _, back, edit, ...x }, i) => (back ? { do: 'set', entity: 'movement', id, fields: { ...edit, account } } : { do: 'create', entity: 'movement', id, fields: { ...x, at: at + i, tags: [], ...edit, account, toAccount: null } }));
