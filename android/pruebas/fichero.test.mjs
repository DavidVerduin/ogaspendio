import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { APP, helper, home, open, photo, reset, sh, sleep, stop, touch, until, web } from './movil.mjs';
import { createServer } from './servidor.mjs';

const server = createServer(4734);
const HEAD = 'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n', pay = (day, note, amount) => `CARD_PAYMENT,Current,2026-12-${day} 10:11:12,2026-12-${day} 11:00:00,${note},${amount},0.00,EUR,COMPLETED,50.00\n`;
/** Otra aplicación, que hace de banco, abre o comparte su extracto. */
const order = (action, rows) => `am instrument -w -e action ${action} -e name extracto-inventado.csv -e data ${Buffer.from(HEAD + rows).toString('base64')} ${APP}.ayudante/ayudante.Share`;
const give = (action, rows) => { const out = sh(order(action, rows)); assert.ok(!/Exception|FAILED/.test(out), out); };
before(async () => { helper(); await server.start(); }); after(() => server.end());

test('T33 · Android ofrece Ogaspendio para abrir y compartir el extracto, y no para compartir texto', () => {
  reset(1); const offers = (action, type, more = '') => sh(`cmd package query-activities --brief -a android.intent.action.${action} -c android.intent.category.DEFAULT -t ${type} ${more}`).includes(APP);
  const EXCEL = ['application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
  for (const t of ['text/csv', 'text/comma-separated-values', 'application/csv', 'text/plain', ...EXCEL]) assert.ok(offers('VIEW', t, '-d content://banco/1'), `abrir ${t}`);
  for (const t of ['text/csv', 'text/comma-separated-values', 'application/csv', ...EXCEL]) assert.ok(offers('SEND', t), `compartir ${t}`);
  assert.equal(offers('SEND', 'text/plain'), false); assert.equal(offers('VIEW', 'image/png', '-d content://banco/1'), false);
});

test('T33 · abrir el fichero enseña la lista, también sin haber entrado, y no se repite al volver desde las recientes', async () => {
  reset(1); give('VIEW', pay('21', 'Bar Inventado', '-4.50') + pay('22', 'Tienda', '-20.00')); let app = await web(); await app.see('Entra para ver los movimientos de extracto-inventado.csv'); await server.enter(app); await app.see('Revolut: 2 movimientos nuevos'); photo('20-lista'); await app.tap('Importar 2'); await app.see('Quedan 2 movimientos');
  give('SEND', pay('24', 'Otro', '-1.00')); await app.see('Revolut: 1 movimiento nuevo'); await app.see('Otro'); app.close(); stop(); // con la aplicación ya abierta
  give('VIEW', pay('25', 'Desde cero', '-1.00')); app = await web(); await app.see('Desde cero'); app.close(); await home(); app = await open(); await app.see('Desde cero'); // sigue donde estaba
  await app.eval("document.querySelector('a[href=\"/movimientos\"]').click()"); await until('sale de la lista', () => app.eval("location.pathname === '/movimientos'")); app.close(); await home(); app = await open(); await sleep(1500); assert.equal(await app.eval('location.pathname'), '/movimientos', 'no lo vuelve a abrir solo'); app.close();
});

test('T33 · al compartirlo, Android pregunta con cuál y sale Ogaspendio', async () => {
  // En otro proceso: no termina hasta que alguien lee el fichero, y antes hay que elegir.
  const bank = spawn('adb', ['shell', order('CHOOSER', pay('26', 'Elegida', '-2.00'))], { stdio: 'ignore' }), done = new Promise((r) => { bank.once('exit', r); });
  await sleep(3000); photo('21-elegir'); await touch('Ogaspendio'); await done; const app = await web(); await app.see('Elegida'); app.close(); await home();
});
