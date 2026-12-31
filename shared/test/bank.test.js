import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bankChanges, planBank } from '../src/bank.js';
import { MAX_AMOUNT, SCHEMA } from '../src/schema.js';
import { readSheets, UNREADABLE } from '../src/sheet.js';

// Los ficheros llevan datos inventados y los han escrito otras bibliotecas (xlwt, openpyxl y SheetJS).
const file = (/** @type {string} */ n) => new Uint8Array(fs.readFileSync(new URL(`./ficheros/${n}`, import.meta.url))), bytes = (/** @type {string} */ s) => new TextEncoder().encode(s);
const plan = async (/** @type {Uint8Array | string} */ f, /** @type {any} */ o = {}) => planBank(await readSheets(typeof f === 'string' ? bytes(f) : f), { movements: [], state: () => null, ...o });
const brief = (/** @type {any} */ p) => p.items.map((/** @type {any} */ x) => [x.date, x.type, x.amount, x.note, x.doubt]);
const ING = [['2026-12-28', 'expense', 2345, 'Pago en TIENDA ÑANDÚ', ''], ['2026-12-27', 'expense', 900, 'Pago en CINE €URO · con Luis', ''], ['2026-12-26', 'income', 123450, 'Nomina EMPRESA INVENTADA', ''], ['2026-12-25', 'expense', 20000, 'Traspaso emitido', 'propio']];
const INGCSV = 'Movimientos de la Cuenta\nTitular:;Persona Inventada\n;;\nF. VALOR;CATEGORÍA;SUBCATEGORÍA;DESCRIPCIÓN;COMENTARIO;IMPORTE (€);SALDO (€)\n28/12/2026;Alimentación;Supermercados;Pago en TIENDA ÑANDÚ;;-23,45;976,55\n27/12/2026;Ocio;Cine;Pago en CINE €URO;con Luis;-9,00;1.000,00\n26/12/2026;Ingresos;Nómina;Nomina EMPRESA INVENTADA;;1.234,50;1.009,00\n25/12/2026;Movimientos excluidos;Traspaso entre cuentas;Traspaso emitido;;-200,00;-225,50\n';
const HEAD = 'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n', REVOLUT = `${HEAD}TOPUP,Current,2026-12-20 09:00:00,2026-12-20 09:00:05,Top-Up by *0000,100.00,0.00,EUR,COMPLETED,100.00
CARD_PAYMENT,Current,2026-12-21 10:11:12,2026-12-22 03:00:00,Bar Inventado,-4.50,0.00,EUR,COMPLETED,95.50
CARD_PAYMENT,Current,2026-12-21 10:15:00,2026-12-22 03:00:00,Bar Inventado,-4.50,0.00,EUR,COMPLETED,91.00
ATM,Current,2026-12-22 12:00:00,2026-12-22 12:00:00,"Cajero, calle Falsa",-20.00,0.40,EUR,COMPLETED,70.60
TRANSFER,Current,2026-12-23 12:00:00,2026-12-23 12:00:00,To EUR Pocket Viaje,-10.00,0.00,EUR,COMPLETED,60.60
CARD_PAYMENT,Current,2026-12-24 12:00:00,,Hotel Inventado,-60.00,0.00,EUR,PENDING,
CARD_PAYMENT,Current,2026-12-24 13:00:00,,Tienda,-5.00,0.00,EUR,REVERTED,
CARD_PAYMENT,Current,2026-12-24 14:00:00,2026-12-25 00:00:00,Shop,-5.00,0.00,USD,COMPLETED,1.00
CARD_REFUND,Current,2026-12-25 14:00:00,2026-12-25 15:00:00,Bar Inventado,4.50,0.00,EUR,COMPLETED,65.10
`;

test('ING: los cuatro ficheros y el CSV dan lo mismo, con el mismo identificador', async () => {
  const all = await Promise.all([file('banco.xls'), file('banco.xlsx'), file('banco-2.xlsx'), INGCSV].map((f) => plan(f))); for (const p of all) { assert.equal(p.bank, 'ING'); assert.deepEqual(brief(p), ING); assert.deepEqual(p.items.map((x) => x.id), all[0].items.map((x) => x.id)); }
  const latin = Uint8Array.from([...INGCSV.replaceAll('€', '')].map((c) => c.charCodeAt(0))); assert.equal((await plan(latin)).items[0].note, 'Pago en TIENDA ÑANDÚ'); const wide = new Uint8Array(Buffer.from('\uFEFF' + INGCSV.replaceAll(';', '\t'), 'utf16le')); assert.deepEqual(brief(await plan(wide)), ING);
  const html = `<html><table><tr><td>Titular</td></tr></table><table border=1>${INGCSV.trim().split('\n').slice(3).map((l) => `<tr>${l.split(';').map((c) => `<td class="x">${c.replace('€', '&euro;')}</td>`).join('')}</tr>`).join('\n')}</table></html>`; assert.deepEqual(brief(await plan(html)), ING);
});

test('un Excel antiguo con cientos de filas, cuyos textos ocupan varios registros', async () => {
  const p = await plan(file('banco-largo.xls')); assert.equal(p.items.length, 404); assert.equal(p.unread, 0); assert.equal(new Set(p.items.map((x) => x.id)).size, 404); for (let i = 0; i < 400; i++) { const x = p.items.find((y) => y.note.startsWith(`Compra número ${i} en`)); assert.equal(x?.amount, Math.round((i + 1) * 25)); assert.equal(x?.note, `Compra número ${i} en ESTABLECIMIENTO ${'Ñ€abcdefghij'.repeat(3)}${i % 3 ? '' : ' · nota €'}`); }
});

test('Revolut: comisiones, recargas, pendientes, anulados y otras monedas', async () => {
  const p = await plan(REVOLUT); assert.equal(p.bank, 'Revolut'); assert.deepEqual([p.pending, p.void, p.foreign, p.already, p.unread], [1, 1, 1, 0, 0]);
  assert.deepEqual(brief(p), [['2026-12-25', 'income', 450, 'Bar Inventado', ''], ['2026-12-23', 'expense', 1000, 'To EUR Pocket Viaje', 'propio'], ['2026-12-22', 'expense', 2040, 'Cajero, calle Falsa', ''], ['2026-12-21', 'expense', 450, 'Bar Inventado', ''], ['2026-12-21', 'expense', 450, 'Bar Inventado', ''], ['2026-12-20', 'income', 10000, 'Top-Up by *0000', 'propio']]);
  assert.equal(new Set(p.items.map((x) => x.id)).size, 6); const es = await plan('Tipo,Producto,Fecha de inicio,Fecha de finalización,Descripción,Importe,Comisión,Divisa,Estado,Saldo\nPago con tarjeta,Actual,2026-12-21 10:11:12,2026-12-22 03:00:00,Bar Inventado,-4.50,0.00,EUR,COMPLETADO,95.50\n'); assert.equal(es.bank, 'Revolut'); assert.equal(es.items[0].id, p.items.find((x) => x.date === '2026-12-21')?.id && es.items[0].id); assert.ok(p.items.some((x) => x.id === es.items[0].id), 'el mismo pago en los dos idiomas');
});

test('dos ficheros que se solapan, o el mismo dos veces, no duplican', async () => {
  const first = await plan(REVOLUT), ids = new Set(first.items.map((x) => x.id)), alive = (/** @type {string} */ id) => (ids.has(id) ? 'alive' : null), again = await plan(REVOLUT, { state: alive }); assert.deepEqual([again.items.length, again.already], [0, 6]);
  const more = `${HEAD}${REVOLUT.split('\n').slice(4).join('\n')}CARD_PAYMENT,Current,2026-12-26 10:00:00,2026-12-26 11:00:00,Nuevo,-1.00,0.00,EUR,COMPLETED,64.10\n`, next = await plan(more, { state: alive }); assert.deepEqual(brief(next), [['2026-12-26', 'expense', 100, 'Nuevo', '']]);
  const night = (/** @type {string} */ d) => `${HEAD}CARD_PAYMENT,Current,${d},${d},Taxi,-9.00,0.00,EUR,COMPLETED,55.10\n`; assert.equal((await plan(night('2026-12-27 00:00:00'))).items[0].id, (await plan(night('2026-12-27'))).items[0].id, 'Excel no guarda la hora de un pago hecho justo a medianoche');
  const same = 'Fecha;Concepto;Importe\n01/12/2026;Metro;-1,50\n01/12/2026;Metro;-1,50\n', two = await plan(same); assert.equal(two.bank, null); assert.equal(new Set(two.items.map((x) => x.id)).size, 2, 'dos billetes iguales el mismo día son dos');
});

test('lo que parece ya apuntado sale sin marcar, una vez por cada movimiento', async () => {
  const m = (/** @type {any} */ x) => ({ id: 'm', type: 'expense', amount: 450, date: '2026-12-22', account: 'c1', ...x }), doubts = async (/** @type {any[]} */ movements, o = {}) => (await plan(REVOLUT, { movements, ...o })).items.filter((x) => x.doubt === 'repetido').map((x) => [x.date, x.type, x.amount]);
  assert.deepEqual(await doubts([m({})]), [['2026-12-21', 'expense', 450]]); assert.equal((await doubts([m({}), m({ id: 'n', date: '2026-12-18' })])).length, 2); assert.deepEqual(await doubts([m({ date: '2026-12-17' }), m({ date: '2026-12-25' }), m({ amount: 451 })]), []); assert.deepEqual(await doubts([m({ type: 'income' })]), [['2026-12-25', 'income', 450]]);
  assert.deepEqual(await doubts([m({ amount: 680, whole: 2040 })]), [['2026-12-22', 'expense', 2040]], 'de un gasto repartido cuenta lo que se pagó');
  const { items } = await plan(REVOLUT), bar = items.filter((x) => x.date === '2026-12-21'); assert.deepEqual(await doubts([m({ id: bar[0].id })], { state: (/** @type {string} */ id) => (id === bar[0].id ? 'alive' : null) }), [], 'el que ya se importó de este fichero no tapa a otro igual');
});

test('lo que se importó y se borró no vuelve solo, pero se puede recuperar', async () => {
  const { items } = await plan(REVOLUT), gone = items.find((x) => x.type === 'income' && !x.doubt)?.id, one = await plan(REVOLUT, { state: (/** @type {string} */ id) => (id === gone ? 'deleted' : 'alive') }); assert.deepEqual(brief(one), [['2026-12-25', 'income', 450, 'Bar Inventado', 'borrado']]); assert.equal(one.already, 5);
  assert.deepEqual(bankChanges(one.items, 'c2', 5), [{ do: 'set', entity: 'movement', id: gone, fields: { account: 'c2' } }], 'vuelve como estaba, con sus tags');
  const all = await plan(REVOLUT, { state: () => 'deleted' }); assert.deepEqual(brief(all), brief({ items }), 'si se deshizo la importación entera, se propone igual que la primera vez'); assert.ok(bankChanges(all.items, 'c2', 5).every((c) => c.do === 'set'));
});

test('lo elegido entra sin tags, en orden y con campos válidos', async () => {
  const { items } = await plan(REVOLUT), l = bankChanges(items, 'cuenta-1', 1000); assert.equal(l.length, 6); assert.deepEqual(l[0], { do: 'create', entity: 'movement', id: items[5].id, fields: { date: '2026-12-20', type: 'income', amount: 10000, note: 'Top-Up by *0000', at: 1000, tags: [], account: 'cuenta-1', toAccount: null } });
  for (const c of l) for (const [k, v] of Object.entries(/** @type {any} */ (c).fields)) assert.ok(SCHEMA.movement.fields[k](v), k); assert.equal(/** @type {any} */ (l[5]).fields.at, 1005);
});

test('un fichero que no vale se explica', async () => {
  for (const f of ['', 'hola', 'a,b,c\n1,2,3\n', '<table><tr><td>x</td></tr></table>', 'Fecha;Importe\n01/12/2026;3\n']) await assert.rejects(plan(f), /columnas de fecha/);
  for (const f of [new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]), new Uint8Array(600).fill(0xff).map((_, i) => [0xd0, 0xcf, 0x11, 0xe0][i] ?? 0), file('banco.xls').slice(0, 2000), file('banco.xlsx').slice(0, 3000)]) await assert.rejects(plan(f), { message: UNREADABLE });
  const p = await plan('Fecha;Concepto;Importe\nayer;X;-1,00\n01/12/2026;X;mil\n01/12/2026;Cero;0,00\n01/12/2026;Enorme;-9999999999999,00\n02/12/2026;Bien;-1,00\nTotal;;\n'); assert.deepEqual([p.items.length, p.unread], [1, 3]);
});

/** Fecha; hora o, si no hay, saldo; céntimos y texto. Calculados aparte a partir de esa clave. */
const GOLDEN = ['bnk-1bkd641t1e4-0', 'bnk-1qjurbdigak-0', 'bnk-cm3sfybisf-0', 'bnk-gukmli1e3j-0', 'bnk-ljc1b87zxw-0', 'bnk-wysvsb1udn-0'];

// ---------- Cada columna, con todos los nombres que se admiten ----------
const row = async (/** @type {Record<string, string>} */ cells, o = {}) => plan(`${Object.keys(cells).join(';')}\n${Object.values(cells).join(';')}\n`, o), first = async (/** @type {Record<string, string>} */ cells) => (await row(cells)).items[0];
const base = { Fecha: '03/12/2026', Concepto: 'Bar', Importe: '-5,00' };

test('las columnas se reconocen por cualquiera de sus nombres', async () => {
  for (const n of ['Started Date', 'Fecha de inicio', 'Fecha inicio', 'F. Operación', 'Fecha operación', 'Fecha de operación', 'F. VALOR', 'Fecha valor', 'Fecha  de   valor', 'FECHA', 'Date', 'Completed Date']) assert.deepEqual(brief(await row({ [n]: '03/12/2026', Concepto: 'Bar', Importe: '-5,00' })), [['2026-12-03', 'expense', 500, 'Bar', '']], n);
  for (const n of ['Descripción', 'Description', 'Concepto']) assert.equal((await first({ Fecha: '03/12/2026', [n]: 'Bar', Importe: '-5,00' }))?.note, 'Bar', n);
  for (const n of ['IMPORTE (€)', 'Importe(EUR)', 'Amount', 'Cantidad']) assert.equal((await first({ Fecha: '03/12/2026', Concepto: 'Bar', [n]: '-5,00' }))?.amount, 500, n);
  for (const n of ['Comentario', 'Comment']) assert.equal((await first({ ...base, [n]: 'con Luis' })).note, 'Bar · con Luis', n);
  for (const n of ['Fee', 'Comisión', 'Tarifa']) { assert.equal((await first({ ...base, [n]: '0,40' })).amount, 540, n); assert.equal((await first({ ...base, [n]: '' })).amount, 500, n); }
  for (const n of ['Currency', 'Divisa', 'Moneda']) { assert.equal((await row({ ...base, [n]: 'USD' })).foreign, 1, n); for (const v of ['EUR', '€', 'Euro', 'euros', '']) assert.equal((await row({ ...base, [n]: v })).items.length, 1, `${n} ${v}`); }
  for (const n of ['State', 'Estado']) assert.deepEqual([(await row({ ...base, [n]: 'Pendiente' })).pending, (await row({ ...base, [n]: 'Rechazado' })).void, (await row({ ...base, [n]: 'Completado' })).items.length], [1, 1, 1], n);
  for (const n of ['Type', 'Tipo', 'Categoría', 'Category', 'Subcategoría', 'Subcategory']) { assert.equal((await first({ ...base, [n]: 'Traspaso' })).doubt, 'propio', n); assert.equal((await first({ ...base, [n]: 'Compra' })).doubt, '', n); }
  for (const n of ['Saldo', 'Balance']) assert.notEqual((await first({ ...base, [n]: '10,00' })).id, (await first({ ...base, [n]: '20,00' })).id, n);
});

test('la compra se apunta el día en que se hizo, no el del cargo', async () => assert.equal((await first({ 'Completed Date': '05/12/2026', Fecha: '04/12/2026', 'F. Operación': '03/12/2026', Concepto: 'Bar', Importe: '-5,00' })).date, '2026-12-03'));

test('sin una de las tres columnas, o con la cabecera demasiado abajo, no se reconoce', async () => {
  for (const f of ['Concepto;Importe;Saldo\nBar;-1,00;3,00\n', 'Fecha;Importe;Saldo\n03/12/2026;-1,00;3,00\n', 'Fecha;Concepto;Saldo\n03/12/2026;Bar;3,00\n']) await assert.rejects(plan(f), /columnas de fecha/, f);
  for (const h of ['Concepto;Fecha;Importe\nBar;03/12/2026;-1,00\n', 'Importe;Fecha;Concepto\n-1,00;03/12/2026;Bar\n']) assert.deepEqual(brief(await plan(h)), [['2026-12-03', 'expense', 100, 'Bar', '']]);
  const after = (/** @type {number} */ n) => plan(`${'x;y;z\n'.repeat(n)}Fecha;Concepto;Importe\n03/12/2026;Bar;-1,00\n`); assert.equal((await after(59)).items.length, 1); await assert.rejects(after(60), /columnas de fecha/);
});

test('fechas con el mes delante, espacios de más, notas largas y el importe más alto', async () => {
  assert.deepEqual((await plan('Fecha;Concepto;Importe\n12/03/2026;A;-1,00\n12/31/2026;B;-1,00\n')).items.map((x) => x.date), ['2026-12-31', '2026-12-03']); assert.equal((await first(base)).date, '2026-12-03', 'si no se puede saber, el día va delante');
  assert.equal((await first({ ...base, Concepto: '  Bar   de \t la  esquina ' })).note, 'Bar de la esquina'); assert.equal((await first({ ...base, Concepto: 'x'.repeat(400) })).note.length, 300);
  const top = (/** @type {number} */ n) => row({ ...base, Importe: `-${(n / 100).toFixed(2)}` }); assert.equal((await top(MAX_AMOUNT)).items[0].amount, MAX_AMOUNT); assert.deepEqual([(await top(MAX_AMOUNT + 1)).items.length, (await top(MAX_AMOUNT + 1)).unread], [0, 1]);
});

test('qué parece dinero que va de una cuenta propia a otra', async () => {
  for (const s of ['Traspaso emitido', 'Traspasos', 'Top-Up by *0000', 'top up', 'Topup', 'Top-ups', 'Recarga', 'Recargas', 'Exchange to USD', 'Cambio de divisa', 'To EUR Pocket', 'Bolsillo viaje', 'Hucha', 'Saving', 'Savings', 'Cuenta NARANJA', 'Pago a Revolut']) assert.equal((await first({ ...base, Concepto: s })).doubt, 'propio', s);
  for (const s of ['Laptop shop', 'Recargable', 'Bar', 'Revolution']) assert.equal((await first({ ...base, Concepto: s })).doubt, '', s);
  assert.equal((await first({ 'Started Date': '2026-12-03 10:00:00', Description: 'Revolut fee refund', Amount: '5.00' })).doubt, '', 'en el fichero de Revolut su nombre no dice nada');
});

test('los identificadores no cambian nunca: si lo hicieran, volver a importar un fichero lo duplicaría todo', async () => {
  const id = async (/** @type {string} */ date, balance = '50,00', amount = '-5,00') => (await first({ Fecha: date, Concepto: 'Café Sol', Importe: amount, Saldo: balance })).id;
  assert.deepEqual([await id('2026-12-03'), await id('2026-12-03', ''), await id('2026-12-03 10:11:12'), await id('2026-12-03 9:05'), await id('2026-12-03 00:00:30'), await id('2026-12-03', '50,00', '5,00')], GOLDEN);
  for (const t of ['0:00', '00:00', '00:00:00']) assert.equal(await id(`2026-12-03 ${t}`), GOLDEN[0], t); assert.equal(await id('2026-12-03 10:11:12', '99,00'), GOLDEN[2], 'con hora, el saldo no cuenta'); assert.equal(new Set(GOLDEN).size, 6);
  const three = (await plan(`Fecha;Concepto;Importe\n${'03/12/2026;Metro;-1,50\n'.repeat(3)}`)).items.map((x) => x.id); assert.deepEqual(three.map((x) => x.replace(/^bnk-\w+/, '')), ['-0', '-1', '-2']); assert.equal(new Set(three.map((x) => x.slice(0, -2))).size, 1);
});

test('salen de lo más nuevo a lo más viejo, y dentro del día en el orden del banco', async () => assert.deepEqual((await plan(`Fecha;Concepto;Importe\n${['02;a', '04;b', '01;c', '04;d', '03;e', '02;f'].map((x) => `${x.replace(';', '/12/2026;')};-1,00\n`).join('')}`)).items.map((x) => x.note), ['b', 'd', 'e', 'a', 'f', 'c']));

test('un movimiento tapa la fila más cercana en el tiempo, y solo si va en el mismo sentido', async () => {
  const f = 'Fecha;Concepto;Importe\n05/12/2026;lejos;-9,00\n03/12/2026;cerca;-9,00\n01/12/2026;antes;-9,00\n', m = { id: 'm', type: 'expense', amount: 900, date: '2026-12-03', account: 'c' }, hit = async (/** @type {any[]} */ movements) => (await plan(f, { movements })).items.filter((x) => x.doubt).map((x) => `${x.note} ${x.doubt}`);
  assert.deepEqual(await hit([m]), ['cerca repetido']); assert.deepEqual(await hit([m, { ...m, id: 'n', date: '2026-12-06' }]), ['lejos repetido', 'cerca repetido']); assert.deepEqual(await hit([{ ...m, type: 'income' }]), []);
});

test('lo corregido antes de importar entra corregido, con el identificador del fichero', async () => {
  const { items } = await plan(REVOLUT), edit = { amount: 123, date: '2026-12-19', note: 'Cena', type: /** @type {const} */ ('expense'), tags: ['cat-ocio'] };
  const [made, kept] = bankChanges([items[1], { ...items[0], edit }], 'cuenta-1', 7); assert.deepEqual(made, { do: 'create', entity: 'movement', id: items[0].id, fields: { ...edit, at: 7, account: 'cuenta-1', toAccount: null } }); assert.deepEqual(/** @type {any} */ (kept).fields.tags, []);
  assert.deepEqual(bankChanges([{ ...items[0], back: true, edit: { note: 'Otra' } }], 'cuenta-1', 7), [{ do: 'set', entity: 'movement', id: items[0].id, fields: { note: 'Otra', account: 'cuenta-1' } }]);
  assert.equal((await plan(REVOLUT, { state: (id) => (id === items[0].id ? 'alive' : null) })).items.some((x) => x.id === items[0].id), false, 'no se propone otra vez');
});
