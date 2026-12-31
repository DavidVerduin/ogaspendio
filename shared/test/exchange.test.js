import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { parseCsv, plainText, safeText, separatorOf, toCsv } from '../src/csv.js';
import { centsOf, dateOf, dayFirstOf, exportCsv, planImport } from '../src/exchange.js';
import { applyOp, createOp, validateOp } from '../src/ops.js';
import { stampOf } from '../src/hlc.js';

const TAGS = [{ id: 'cat-casa', name: 'Casa', kind: 'expense' }, { id: 'cat-nomina', name: 'Nómina', kind: 'income' }];
const ctx = (x = {}) => ({ tags: TAGS, account: 'cuenta-efectivo', state: () => null, ...x }), valid = (changes) => { for (const c of changes) if (c.do === 'create') assert.equal(validateOp(createOp(c.entity, c.id, c.fields, { id: 'oper-1', group: 'grup-1', stamp: stampOf(1, 0, 'aparato1') })), null, JSON.stringify(c)); };
const MONEFY = `date,account,category,amount,currency,converted amount,currency,description
26/12/2026,Efectivo,Casa,"-1,234.56",EUR,"-1,234.56",EUR,"alquiler, diciembre"
25/12/2026,Banco,Nómina,2000,EUR,2000,EUR,
24/12/2026,Banco,To 'Efectivo',-50,EUR,-50,EUR,
24/12/2026,Efectivo,From 'Banco',50,EUR,50,EUR,
01/12/2026,Banco,Initial balance 'Banco',100.5,EUR,100.5,EUR,
23/12/2026,Efectivo,Food,-3.5,EUR,-3.5,EUR,pan
23/12/2026,Efectivo,Food,-3.5,EUR,-3.5,EUR,pan
`;
test('CSV: separadores, comillas, saltos de línea y BOM', () => {
  assert.equal(separatorOf('a;b;"c,d,e,f"'), ';'); assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""\nz", 2 \n\n,\n'), [['a', 'b'], ['x, "y"\nz', '2']]); assert.deepEqual(parseCsv('a\tb'), [['a', 'b']]); assert.deepEqual(parseCsv('a|b;c', ';'), [['a|b', 'c']]);
  const cell = fc.string().map((s) => s.trim()).filter((s) => s !== ''); fc.assert(fc.property(fc.array(fc.array(cell, { minLength: 2, maxLength: 4 }), { minLength: 1 }), (rows) => assert.deepEqual(parseCsv(toCsv(rows), ';'), rows.map((r) => r.map((x) => x.replace(/^\uFEFF/, (m) => m))))));
});
test('una nota no se convierte en fórmula, y al volver es la misma', () => { assert.equal(safeText('=1+1'), "'=1+1"); assert.equal(safeText('pan'), 'pan'); fc.assert(fc.property(fc.string(), (s) => assert.equal(plainText(safeText(s)), s))); });
test('importes con coma o punto', () => {
  for (const [v, r] of [['1.234,56', 123456], ['-1,234.5', -123450], ['−3 €', -300], ['12', 1200], ['0,07', 7], ['12.5', 1250], ['1,5000', 150], ['1234.500', 123450], ['0.500', 50], ['1.234.567,8', 123456780], ['x', null], ['', null], ['1.2.3', null], ['12.34.56', null], ['1.2345.678', null], ['5-', null]]) assert.equal(centsOf(v), r, v);
});
test('Monefy usa el mismo signo para los millares y para los decimales', () => {
  for (const [v, r] of [['1.234.56', 123456], ['-9.876.54', -987654], ['7.000', 700000], ['-7.000', -700000], ['1.234.5', 123450], ['1,234,56', 123456], ['12.345.678.9', 1234567890]]) assert.equal(centsOf(v), r, v);
  const p = planImport('date,account,category,amount,currency,converted amount,currency,description\n26/12/2026,Efectivo,Nómina,1.234.56,EUR,1.234.56,EUR,\n25/12/2026,Efectivo,Casa,-7.000,EUR,-7.000,EUR,obra\n24/12/2026,Efectivo,Casa,-3.5,EUR,-3.5,EUR,pan\n', ctx());
  valid(p.changes); assert.deepEqual(p.problems, []); assert.deepEqual(p.changes.map((c) => c.fields.amount), [123456, 700000, 350]);
});
test('propiedad: un importe escrito con cualquiera de las costumbres se lee igual', () => {
  const group = (n, sep) => String(n).replace(/\B(?=(\d{3})+$)/g, sep);
  fc.assert(fc.property(fc.integer({ min: 1, max: 1e11 }), fc.constantFrom(['.', ','], [',', '.'], ['.', '.'], ['', ','], ['', '.'], [' ', ',']), fc.boolean(), (cents, [sep, dec], neg) => {
    assert.equal(centsOf(`${neg ? '-' : ''}${group(Math.floor(cents / 100), sep)}${dec}${String(cents % 100).padStart(2, '0')}`), neg ? -cents : cents);
  }), { numRuns: 500 });
});
test('fechas: el fichero dice si va antes el día o el mes', () => {
  assert.equal(dayFirstOf(['01/02/2026', '26/12/2026']), true); assert.equal(dayFirstOf(['01/02/2026', '12/26/2026']), false); assert.equal(dayFirstOf(['01/02/2026']), null); assert.equal(dayFirstOf(['2026-01-02']), true); assert.equal(dateOf('1/2/26', true), '2026-02-01'); assert.equal(dateOf('12/26/2026', false), '2026-12-26'); assert.equal(dateOf('2026-12-26T10:00', true), '2026-12-26'); assert.equal(dateOf('31/02/2026', true), null); assert.equal(dateOf('ayer', true), null);
});
test('un CSV como el de Monefy: todas sus cuentas se juntan en una, y los traspasos no entran', () => {
  const p = planImport(MONEFY, ctx()); valid(p.changes); assert.equal(p.count, 4); assert.equal(p.transfers, 1); assert.equal(p.newTags, 1); assert.deepEqual(p.problems, []); assert.equal(p.from, '2026-12-23'); assert.equal(p.to, '2026-12-26'); assert.equal(p.expense, 124156); assert.equal(p.income, 200000); assert.deepEqual(p.currencies, ['EUR']); assert.equal(p.ambiguous, false);
  const by = (e) => p.changes.filter((c) => c.entity === e).map((c) => c.fields); assert.equal(by('tag')[0].name, 'Food'); assert.equal(by('tag')[0].icon, 'shopping-cart'); assert.deepEqual(by('account'), []); assert.deepEqual(p.changes.filter((c) => c.do === 'edit'), [{ do: 'edit', id: 'cuenta-efectivo', changes: { initial: 10050 } }]);
  const [rent, pay, a, b] = by('movement'); assert.deepEqual([rent.type, rent.amount, rent.tags, rent.note], ['expense', 123456, ['cat-casa'], 'alquiler, diciembre']); assert.deepEqual([pay.type, pay.tags], ['income', ['cat-nomina']]); assert.deepEqual({ ...a, at: 0 }, { ...b, at: 0 }, 'dos gastos iguales son dos gastos'); assert.ok(by('movement').every((m) => m.account === 'cuenta-efectivo')); assert.equal(new Set(p.changes.map((c) => c.id)).size, p.changes.length);
});
test('el saldo inicial solo se pone si no había, y suma el de todas las cuentas del fichero', () => {
  const file = "fecha;cuenta;categoría;importe\n01/02/2026;Banco;Saldo inicial 'Banco';100\n01/02/2026;Efectivo;Saldo inicial 'Efectivo';-30,5\n", initial = (x) => planImport(file, ctx(x)).changes; assert.deepEqual(initial({}), [{ do: 'edit', id: 'cuenta-efectivo', changes: { initial: 6950 } }]); assert.deepEqual(initial({ opening: 6950 }), []); assert.deepEqual(initial({ opening: -1 }), []);
});
test('los identificadores no cambian al dejar de usar cuentas: lo ya importado se reconoce', () => {
  assert.deepEqual(planImport(MONEFY, ctx()).changes.filter((c) => c.entity === 'movement').map((c) => c.id), ['imp-1bkjbhl4cer-1', 'imp-1xmc5mjri8b-1', 'imp-gfk20ciu5q-1', 'imp-gfk20ciu5q-2']);
});
test('repetir la importación no duplica, y lo deshecho se recupera', () => {
  const ids = new Set(planImport(MONEFY, ctx()).changes.map((c) => c.id)); const again = planImport(MONEFY, ctx({ state: (id) => (ids.has(id) ? 'alive' : null), opening: 10050 })); assert.equal(again.count, 0); assert.equal(again.already, 4); const undone = planImport(MONEFY, ctx({ state: (id) => (ids.has(id) ? 'deleted' : null) })); assert.equal(undone.count, 4); assert.ok(undone.changes.every((c) => c.do === 'restore' || c.id === 'cuenta-efectivo'));
});
test('filas con errores se cuentan y no se importan; un fichero ajeno se rechaza', () => {
  const p = planImport('fecha;categoría;importe;moneda\n99/99/2026;Casa;1;USD\n01/02/2026;Casa;x;eur\n01/02/2026;Casa;0;\n01/02/2026;;-5;\n01/02/2026;;5;', ctx({ tags: [] })); assert.deepEqual(p.problems.map((x) => x.line), [2, 3, 4]); assert.equal(p.count, 2); assert.equal(p.ambiguous, true); assert.deepEqual(p.changes.map((c) => [c.entity, c.fields.type, c.fields.tags]), [['movement', 'expense', []], ['movement', 'income', []]], 'sin categoría entra sin tags'); valid(p.changes);
  assert.equal(planImport('fecha;categoría;importe\n01/02/2026;Casa;-1', ctx({ dayFirst: false })).from, '2026-01-02'); assert.throws(() => planImport('nombre,edad\nAna,3', ctx()), /falta la columna «fecha», «importe», «tags»/); assert.throws(() => planImport('', ctx()), /No parece/); const old = planImport('fecha;tipo;cuenta;cuenta destino;categoría;importe\n2026-01-01;transferencia;Efectivo;Banco;;-5\n2026-01-01;gasto;Banco;;Casa;-6', ctx()); assert.deepEqual([old.transfers, old.count, old.changes[0].fields.amount], [1, 1, 600], 'lo exportado por una versión anterior');
});
test('exportar e importar deja exactamente lo mismo', () => {
  const note = fc.string({ maxLength: 40 }).map((s) => s.trim().replace(/\r/g, '')); const mv = fc.record({ id: fc.uuid(), type: fc.constantFrom('expense', 'income'), amount: fc.integer({ min: 1, max: 1e8 }), date: fc.constantFrom('2026-01-31', '2025-12-01'), note });
  fc.assert(fc.property(fc.uniqueArray(mv, { selector: (m) => m.id, minLength: 1, maxLength: 20 }), (l) => {
    const list = l.map((m, at) => ({ ...m, at, account: 'cuenta-efectivo', tags: { expense: ['cat-casa'], income: ['cat-nomina'] }[m.type] })), p = planImport(exportCsv(list, TAGS), ctx()); assert.deepEqual(p.problems, []); valid(p.changes);
    const back = new Map(p.changes.map((c) => [c.id, c.fields])); for (const { id, at, ...m } of list) assert.deepEqual({ ...back.get(id), at: 0 }, { ...m, at: 0 }); assert.equal(p.changes.length, list.length);
  }), { numRuns: 300 }); assert.ok(applyOp);
});
test('exportar: por fecha y hora, con signo y céntimos', () => {
  const m = (id, type, amount, date, at) => ({ id, type, amount, date, ...(at === undefined ? {} : { at }), account: 'cuenta-efectivo', tags: { expense: ['cat-casa'], income: ['cat-nomina'] }[type] });
  const rows = parseCsv(exportCsv([m('mov-3', 'income', 5, '2026-02-01', 9), m('mov-2', 'expense', 123456, '2026-02-01', 3), m('mov-4', 'expense', 100, '2026-03-01', 1), m('mov-1', 'expense', 70, '2026-02-01')], TAGS), ';');
  assert.deepEqual(rows, [['fecha', 'tipo', 'tags', 'importe', 'nota', 'id'], ['2026-02-01', 'gasto', 'Casa', '-0,70', '', 'mov-1'], ['2026-02-01', 'gasto', 'Casa', '-1234,56', '', 'mov-2'], ['2026-02-01', 'ingreso', 'Nómina', '0,05', '', 'mov-3'], ['2026-03-01', 'gasto', 'Casa', '-1,00', '', 'mov-4']]);
});
test('límites al importar: lo largo se recorta, lo enorme no entra y la moneda es opcional', () => {
  const long = 'x'.repeat(60), p = planImport(`fecha;cuenta;categoría;importe;nota\n01/02/2026;${long};${long};-5;${'n'.repeat(400)}\n01/02/2026;Dos;Otra;1000000000,00;\n01/02/2026;Dos;Otra;1000000000,01;`, ctx()); valid(p.changes);
  assert.deepEqual(p.problems, [{ line: 4, error: 'Importe no válido: «1000000000,01»' }]); assert.deepEqual(p.currencies, []); assert.equal(p.from, '2026-02-01', 'sin más pistas, primero el día'); assert.equal(p.changes.find((c) => c.entity === 'movement').fields.note.length, 300);
  { const l = p.changes.filter((c) => c.entity === 'tag').map((c) => c.fields); assert.equal(l[0].name.length, 40); assert.deepEqual(l.map((f) => [f.order, f.archived]), [[100, false], [101, false]]); }
  assert.equal(planImport('fecha;categoría;importe', ctx()).ambiguous, false);
});
test('varios tags: se separan con una barra, al ir y al volver', () => {
  const p = planImport('fecha;tags;importe\n01/02/2026;Casa | Viaje|casa;-5\n02/02/2026;Viaje;-6', ctx()), trip = p.changes.find((c) => c.entity === 'tag').id; valid(p.changes); assert.equal(p.newTags, 1); assert.deepEqual(p.changes.filter((c) => c.entity === 'movement').map((c) => c.fields.tags), [['cat-casa', trip], [trip]]);
  const tags = [...TAGS, { id: 'tag-raro', name: 'a|b', kind: 'expense' }], text = exportCsv([{ id: 'mov-1', type: 'expense', amount: 5, date: '2026-01-01', account: 'cuenta-efectivo', tags: ['tag-raro', 'cat-casa', 'borrado'] }, { id: 'mov-2', type: 'expense', amount: 5, date: '2026-01-02', account: 'cuenta-efectivo' }], tags); assert.deepEqual(parseCsv(text, ';').slice(1).map((r) => r[2]), ['a/b|Casa', '']);
  assert.equal(planImport(`fecha;tags;importe\n01/02/2026;${Array.from({ length: 30 }, (_, i) => `t${i}`).join('|')};-5`, ctx()).changes.at(-1).fields.tags.length, 20);
});
