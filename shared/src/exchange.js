/**
 * Importar y exportar movimientos en CSV. Sirve para el de Monefy y para el propio, porque busca las columnas por su nombre.
 * Cada fila tiene un identificador calculado a partir de su contenido: importar dos veces el mismo fichero no duplica nada.
 */
import { parseCsv, plainText, safeText, toCsv } from './csv.js';
import { isDate, ID, MAX_AMOUNT } from './schema.js';
import { plain } from './search.js';

/** @typedef {import('../client/engine.js').Change} Change */
/** @typedef {{ id: string, name: string, kind?: string }} Named */
/** @typedef {{ line: number, error: string }} Problem */

const COLUMNS = {
  id: ['id'], date: ['date', 'fecha'], type: ['type', 'tipo'], account: ['account', 'cuenta'], to: ['to account', 'cuenta destino'], category: ['category', 'categoria'],
  amount: ['amount', 'importe', 'cantidad', 'monto'], note: ['description', 'descripcion', 'note', 'nota', 'comentario'], currency: ['currency', 'moneda', 'divisa'],
};
const TYPES = { expense: 'gasto', income: 'ingreso', transfer: 'transferencia' };
const TRANSFER = /^(to|from|a|de|hacia|desde)\s+['"«“](.+)['"»”]$/i, OPENING = /^(initial balance|balance inicial|saldo inicial)\b/i;
const COLORS = ['#4a7fd6', '#e8703a', '#2e9e6b', '#b553c4', '#e0a526', '#2ba5b5', '#d9506b', '#7a6ad8', '#8a6d4f', '#e2679f', '#6fa83a', '#6f7c86'];
/** @type {[RegExp, string][]} */
const ICONS = [[/comida|food|super|grocer/, 'shopping-cart'], [/restaur|eating|cena/, 'utensils'], [/cafe|coffee/, 'coffee'], [/casa|house|home|hogar|alquiler|rent/, 'house'], [/taxi|coche|car\b/, 'car'], [/transpor|bus|metro/, 'bus'], [/salud|health|medic/, 'heart-pulse'], [/ropa|clothes/, 'shirt'], [/ocio|entertain|cine/, 'clapperboard'], [/regalo|gift/, 'gift'], [/mascota|pet/, 'paw-print'], [/factura|bill|luz|agua/, 'receipt'], [/deporte|sport|gym/, 'dumbbell'], [/viaje|travel/, 'plane'], [/telefono|phone|communic/, 'smartphone'], [/salario|nomina|salary/, 'briefcase'], [/ahorro|saving|deposit/, 'piggy-bank'], [/higiene|toilet/, 'droplets']];

/** Huella de un texto en base 36 (cyrb53). @param {string} s */
export function hash(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/** ¿Coma o punto decimal? Lo dice el fichero entero, no cada número. @param {string[]} values */
export function decimalOf(values) {
  let comma = 0, dot = 0;
  for (const v of values) { const m = /([.,])\d{1,2}$/.exec(v.replace(/[^\d.,]/g, '')); if (m) { if (m[1] === ',') comma++; else dot++; } }
  // Sin decimales a la vista, un separador seguido de tres cifras es de millares.
  if (!comma && !dot) return values.some((v) => /\d\.\d{3}(\D|$)/.test(v)) ? ',' : '.';
  return comma > dot ? ',' : '.';
}
/** Céntimos con signo, o null. @param {string} v @param {string} dec */
export function centsOf(v, dec) {
  const s = v.replace(/[−–]/g, '-').replace(/[^\d.,-]/g, '').replaceAll(dec === ',' ? '.' : ',', '');
  const m = /^(-?)(\d+)(?:[.,](\d{1,2})0*)?$/.exec(s);
  return m ? (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'))) : null;
}
/** Orden de día y mes: lo resuelve una fecha con un número mayor que 12. null si no se puede saber. @param {string[]} values */
export function dayFirstOf(values) {
  let known = null;
  for (const v of values) { const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]/.exec(v); if (!m) continue; const [a, b] = [Number(m[1]), Number(m[2])]; if (a > 12 && b <= 12) known = true; else if (b > 12 && a <= 12) known = known ?? false; }
  return values.some((v) => /^\d{1,2}[/.-]\d{1,2}[/.-]/.test(v)) ? known : true;
}
/** @param {string} v @param {boolean} dayFirst */
export function dateOf(v, dayFirst) {
  const iso = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/.exec(v), m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(v);
  const [y, a, b] = iso ? [iso[1], iso[2], iso[3]] : m ? [m[3].length === 2 ? `20${m[3]}` : m[3], dayFirst ? m[2] : m[1], dayFirst ? m[1] : m[2]] : ['', '', ''];
  const d = `${y}-${a.padStart(2, '0')}-${b.padStart(2, '0')}`;
  return isDate(d) ? d : null;
}

/**
 * Lee el fichero y prepara los cambios, sin aplicarlos. Las cuentas y categorías que falten se crean.
 * @param {string} text
 * @param {{ categories: Named[], accounts: (Named & { initial?: number })[], state: (id: string) => 'alive' | 'deleted' | null, dayFirst?: boolean }} o
 */
export function planImport(text, { categories, accounts, state, dayFirst }) {
  const rows = parseCsv(text), head = (rows[0] ?? []).map(plain);
  /** @type {Record<string, number>} */
  const col = {};
  for (const [k, names] of Object.entries(COLUMNS)) col[k] = head.findIndex((h) => names.includes(h));
  const missing = ['date', 'amount', 'category'].filter((k) => col[k] < 0);
  if (missing.length) throw new Error(`No parece un fichero de movimientos: falta la columna «${missing.map((k) => COLUMNS[/** @type {'date'} */ (k)].at(1)).join('», «')}»`);
  const body = rows.slice(1), at = (/** @type {string[]} */ r, /** @type {string} */ k) => (col[k] < 0 ? '' : plainText(r[col[k]] ?? ''));
  const dec = decimalOf(body.map((r) => at(r, 'amount'))), known = dayFirstOf(body.map((r) => at(r, 'date'))), first = known ?? dayFirst ?? true;
  /** @type {Change[]} */
  const making = [];
  /** @type {Change[]} */
  const moves = [];
  /** @type {Problem[]} */
  const problems = [];
  /** @type {Map<string, string>} */
  const cats = new Map(categories.map((c) => [`${c.kind}|${plain(c.name)}`, c.id])), accs = new Map(accounts.map((a) => [plain(a.name), a.id])), opening = new Map(), seen = new Map(), currencies = new Set();
  let already = 0, from = '', to = '', newCats = 0, newAccs = 0, income = 0, expense = 0;
  /** @param {string} id @param {string} entity @param {Record<string, any>} fields */
  const make = (id, entity, fields) => making.push(state(id) === 'deleted' ? { do: 'restore', id } : { do: 'create', entity, id, fields });
  /** @param {string} name */
  const account = (name) => {
    const n = name || 'Efectivo', k = plain(n); let id = accs.get(k);
    if (!id) { id = `cta-imp-${hash(k)}`; accs.set(k, id); if (state(id) !== 'alive') { make(id, 'account', { name: n.slice(0, 40), icon: 'wallet', color: COLORS[accs.size % COLORS.length], initial: 0, order: 100 + newAccs++, archived: false }); } }
    return id;
  };
  /** @param {string} name @param {string} kind */
  const category = (name, kind) => {
    const n = name || (kind === 'income' ? 'Otros ingresos' : 'Otros'), k = `${kind}|${plain(n)}`; let id = cats.get(k);
    if (!id) { id = `cat-imp-${hash(k)}`; cats.set(k, id); if (state(id) !== 'alive') make(id, 'category', { name: n.slice(0, 40), kind, icon: ICONS.find(([re]) => re.test(plain(n)))?.[1] ?? 'shapes', color: COLORS[cats.size % COLORS.length], order: 100 + newCats++, archived: false }); }
    return id;
  };
  body.forEach((r, i) => {
    const line = i + 2, cents = centsOf(at(r, 'amount'), dec), date = dateOf(at(r, 'date'), first), cat = at(r, 'category'), kind = Object.entries(TYPES).find(([k, v]) => [k, v].includes(plain(at(r, 'type'))))?.[0];
    if (!date) { problems.push({ line, error: `Fecha no válida: «${at(r, 'date')}»` }); return; }
    if (cents === null || Math.abs(cents) > MAX_AMOUNT) { problems.push({ line, error: `Importe no válido: «${at(r, 'amount')}»` }); return; }
    if (!cents) { problems.push({ line, error: 'Importe cero' }); return; }
    if (at(r, 'currency')) currencies.add(at(r, 'currency').toUpperCase());
    const key = [date, cents, plain(at(r, 'account')), plain(cat), at(r, 'note'), at(r, 'to')].join('|'), n = (seen.get(key) ?? 0) + 1; seen.set(key, n);
    const own = at(r, 'id'), id = ID.test(own) ? own : `imp-${hash(key)}-${n}`, amount = Math.abs(cents), note = at(r, 'note').slice(0, 300), t = kind ? null : TRANSFER.exec(cat);
    // Monefy apunta cada transferencia dos veces, una por cuenta: solo cuenta la salida.
    if (t && cents > 0) return;
    if (!kind && OPENING.test(cat)) { const a = account(at(r, 'account')); opening.set(a, (opening.get(a) ?? 0) + cents); return; }
    if (!from || date < from) from = date; if (date > to) to = date;
    const type = kind ?? (t ? 'transfer' : cents > 0 ? 'income' : 'expense');
    if (type === 'income') income += amount; else if (type === 'expense') expense += amount;
    if (state(id) === 'alive') { already++; return; }
    const a = account(at(r, 'account')), b = type === 'transfer' ? account(t ? t[2] : at(r, 'to')) : null;
    if (a === b) { problems.push({ line, error: 'Transferencia a la misma cuenta' }); return; }
    moves.push(state(id) === 'deleted' ? { do: 'restore', id } : { do: 'create', entity: 'movement', id, fields: { type, amount, date, at: i, category: b ? null : category(cat, type), account: a, toAccount: b, note } });
  });
  // El saldo inicial solo se pone en las cuentas nuevas: en las que ya existen podría contarse dos veces.
  for (const c of making) if (c.do === 'create' && opening.has(c.id ?? '')) c.fields.initial = opening.get(c.id ?? '');
  return { changes: [...making, ...moves], count: moves.length, already, problems, from, to, income, expense, newCategories: newCats, newAccounts: newAccs, dayFirst: first, ambiguous: known === null && body.length > 0, currencies: [...currencies] };
}

/** @param {any[]} movements @param {{ categories: Named[], accounts: Named[] }} o */
export function exportCsv(movements, { categories, accounts }) {
  const cat = new Map(categories.map((c) => [c.id, c.name])), acc = new Map(accounts.map((a) => [a.id, a.name])), name = (/** @type {Map<string, string>} */ m, /** @type {string} */ id) => safeText(m.get(id) ?? '');
  const amount = (/** @type {any} */ m) => { const n = `${Math.floor(m.amount / 100)},${String(m.amount % 100).padStart(2, '0')}`; return m.type === 'income' ? n : `-${n}`; };
  return toCsv([['fecha', 'tipo', 'cuenta', 'cuenta destino', 'categoría', 'importe', 'nota', 'id'], ...[...movements].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at ?? 0) - (b.at ?? 0)))
    .map((m) => [m.date, TYPES[/** @type {'income'} */ (m.type)], name(acc, m.account), name(acc, m.toAccount), name(cat, m.category), amount(m), safeText(m.note ?? ''), m.id])]);
}
