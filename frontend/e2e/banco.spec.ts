import fs from 'node:fs';
import path from 'node:path';
import { expect, Page } from '@playwright/test';
import { androidApp, newUser, pickDate, seed, settled, shot, test } from './helpers';

// Ficheros con datos inventados, escritos por otras bibliotecas.
const FILES = path.join(__dirname, '../../shared/test/ficheros'), HEAD = 'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n';
const pick = (p: Page, name: string, body: string | Buffer = fs.readFileSync(path.join(FILES, name))) => p.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(body as string) });
const pay = (day: string, note: string, amount: string, state = 'COMPLETED', currency = 'EUR', type = 'CARD_PAYMENT') => `${type},Current,2026-12-${day} 10:11:12,2026-12-${day} 11:00:00,${note},${amount},0.00,${currency},${state},50.00\n`;
/** Los ficheros son de diciembre de 2026: la lista de movimientos enseña el mes en curso. */
const NOW = new Date('2026-12-28T12:00:00+01:00');
const row = (p: Page, t: string | RegExp) => p.getByRole('checkbox', { name: t }), go = (p: Page, n: number) => p.getByRole('button', { name: `Importar ${n}`, exact: true });

test('ING: se ve la lista, se elige y pasa a etiquetar; otro fichero con lo mismo no duplica', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info); await page.clock.setFixedTime(NOW); await seed(api, [{ amount: 900, date: '2026-12-26', note: 'el cine' }]); await page.goto('/movimientos'); await expect(page.locator('move-row')).toHaveCount(1); await shot(page, info, '25-boton'); await page.getByRole('link', { name: 'Importar del banco' }).click();
  await expect(page.getByRole('heading', { name: 'Elige el fichero' })).toBeVisible(); await shot(page, info, '25-elegir'); await pick(page, 'banco.xls'); await expect(page.getByText('ING: 4 movimientos nuevos')).toBeVisible(); await expect(page.getByText(/del 25 dic 2026 al 28 dic 2026/)).toBeVisible();
  await expect(row(page, /TIENDA ÑANDÚ/)).toBeChecked(); await expect(row(page, /CINE €URO · con Luis.*Parece ya apuntado/)).not.toBeChecked(); await expect(row(page, /Traspaso emitido.*Parece un traspaso/)).not.toBeChecked(); await expect(page.getByText('+1.234,50')).toBeVisible(); await expect(go(page, 2)).toBeEnabled(); await shot(page, info, '25-lista');
  await page.getByRole('button', { name: 'Todos' }).click(); await expect(go(page, 4)).toBeVisible(); await page.getByRole('button', { name: 'Ninguno' }).click(); await expect(go(page, 0)).toBeDisabled(); await row(page, /TIENDA/).check(); await row(page, /Nomina/).check(); await go(page, 2).click();
  await expect(page.getByText('2 movimientos importados')).toBeVisible(); await expect(page.getByRole('heading', { name: 'Etiquetar' })).toBeVisible(); await expect(page.getByText('Quedan 2 movimientos')).toBeVisible(); await settled(page);
  await page.goto('/banco'); await pick(page, 'banco-2.xlsx'); await expect(page.getByText('ING: 2 movimientos nuevos')).toBeVisible(); await expect(page.getByText('2 ya estaban importados: no se repiten.')).toBeVisible(); await expect(row(page, /TIENDA/)).toHaveCount(0); await expect(go(page, 0)).toBeDisabled(); expect(errors).toEqual([]);
});

test('Revolut: explica lo que no entra y, si se deshace, se puede repetir', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info); await page.goto('/ajustes'); await page.getByRole('link', { name: 'Importar del banco' }).click();
  const body = HEAD + pay('20', 'Top-Up by *0000', '100.00', 'COMPLETED', 'EUR', 'TOPUP') + pay('21', 'Bar Inventado', '-4.50') + pay('22', '"Tienda, calle Falsa"', '-20.00') + pay('23', 'Hotel', '-60.00', 'PENDING') + pay('23', 'Anulado', '-1.00', 'REVERTED') + pay('24', 'Shop', '-5.00', 'COMPLETED', 'USD'); await pick(page, 'extracto.csv', body);
  await expect(page.getByText('Revolut: 3 movimientos nuevos')).toBeVisible(); for (const t of ['1 está pendiente', '1 se anuló', '1 está en otra moneda']) await expect(page.getByText(t)).toBeVisible(); await go(page, 2).click(); await expect(page.getByText('Quedan 2 movimientos')).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click(); await expect(page.getByRole('heading', { name: 'Todo tiene tags' })).toBeVisible(); await settled(page); await page.goto('/banco'); await pick(page, 'extracto.csv', body); await expect(page.getByText('Revolut: 3 movimientos nuevos')).toBeVisible(); await go(page, 2).click(); await expect(page.getByText('Quedan 2 movimientos')).toBeVisible();
  // Borrar uno a propósito no lo trae de vuelta con el siguiente fichero, salvo que se marque.
  await page.goto('/movimientos'); await page.getByLabel('Buscar').fill('Tienda'); await page.getByRole('button', { name: 'Seleccionar' }).click(); await page.getByRole('checkbox', { name: /Tienda/ }).click(); await page.getByRole('button', { name: 'Borrar lo elegido' }).click(); await expect(page.getByText('Borrado', { exact: true })).toBeVisible(); await settled(page);
  await page.goto('/banco'); await pick(page, 'extracto.csv', body + pay('26', 'Nuevo', '-1.00')); await expect(row(page, /Tienda, calle Falsa.*Lo importaste y lo borraste/)).not.toBeChecked(); await expect(go(page, 1)).toBeVisible(); await row(page, /Tienda/).check(); await go(page, 2).click(); await expect(page.getByText('Quedan 3 movimientos')).toBeVisible(); expect(errors).toEqual([]);
});

test('un fichero que no vale se explica, y uno largo se ve por partes', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info); await page.goto('/datos'); await page.getByRole('main').getByRole('link', { name: 'Importar del banco' }).click(); await pick(page, 'foto.xls', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3])); await expect(page.getByRole('alert')).toContainText('No se puede leer este fichero'); await pick(page, 'otro.csv', 'a,b,c\n1,2,3\n'); await expect(page.getByRole('alert')).toContainText('Hacen falta columnas de fecha'); await shot(page, info, '25-error');
  await pick(page, 'banco-largo.xls'); await expect(page.getByText('ING: 404 movimientos nuevos')).toBeVisible(); await expect(page.getByRole('alert')).toHaveCount(0); await expect(page.getByRole('checkbox')).toHaveCount(100); await page.getByRole('button', { name: 'Ver más (304)' }).click(); await expect(page.getByRole('checkbox')).toHaveCount(200); await page.getByRole('button', { name: 'Todos' }).click(); await go(page, 404).click(); await expect(page.getByText('Quedan 404 movimientos')).toBeVisible({ timeout: 15_000 }); await settled(page); await page.goto('/movimientos'); await page.getByLabel('Buscar').fill('ESTABLECIMIENTO'); await expect(page.getByText('400 movimientos en todas las fechas')).toBeVisible(); expect(errors).toEqual([]);
});

const edit = (p: Page, t: string | RegExp) => p.getByRole('button', { name: t }), box = (p: Page) => p.getByRole('dialog', { name: 'Antes de importarlo' });
test('cada movimiento se corrige o se quita antes de importar, y repetir el fichero no lo duplica', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info), body = HEAD + pay('21', 'Bar Inventado', '-4.50') + pay('22', 'Tienda', '-20.00') + pay('23', 'Regalo', '-60.00'); await page.clock.setFixedTime(NOW); await page.goto('/banco'); await pick(page, 'extracto.csv', body); await expect(go(page, 3)).toBeVisible();
  await edit(page, /^Editar Bar Inventado/).click(); await expect(box(page).getByLabel('Importe (€)')).toHaveValue('4,50'); await box(page).getByLabel('Importe (€)').fill('no'); await box(page).getByRole('button', { name: 'Guardar' }).click(); await expect(page.getByText('El importe no es válido')).toBeVisible();
  await box(page).getByLabel('Importe (€)').fill('5,25'); await box(page).getByLabel('Nota').fill('Cañas'); await pickDate(page, 'Fecha', '2026-12-20'); await box(page).getByRole('button', { name: 'Ocio' }).click(); await shot(page, info, 'T33-editar'); await box(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(box(page)).toHaveCount(0); await expect(edit(page, /^Editar Cañas.*20 dic 2026 · Ocio.*5,25/)).toBeVisible();
  await edit(page, /^Editar Regalo/).click(); await box(page).getByRole('radio', { name: 'Ingreso' }).click(); await box(page).getByRole('button', { name: 'Nómina' }).click(); await box(page).getByRole('button', { name: 'Guardar' }).click(); await expect(page.getByText('+60,00')).toBeVisible();
  await edit(page, /^Editar Tienda/).click(); await box(page).getByLabel('Nota').fill('No se guarda'); await page.keyboard.press('Escape'); await expect(box(page)).toHaveCount(0); await expect(page.getByText('No se guarda')).toHaveCount(0);
  await page.getByRole('button', { name: 'Quitar Tienda' }).click(); await expect(row(page, /Tienda/)).toHaveCount(0); await page.getByRole('button', { name: 'Recuperar' }).click(); await expect(row(page, /Tienda/)).toBeChecked(); await page.getByRole('button', { name: 'Quitar Tienda' }).click(); await expect(page.getByText('Has quitado 1.')).toBeVisible(); await shot(page, info, 'T33-lista');
  await go(page, 2).click(); await expect(page).toHaveURL('/movimientos'); await expect(page.locator('move-row')).toHaveCount(2); await expect(page.locator('move-row').filter({ hasText: 'Cañas' })).toContainText('5,25'); await settled(page); // con tags en todos no hay nada que etiquetar
  await page.goto('/banco'); await pick(page, 'extracto.csv', body); await expect(page.getByText('Revolut: 1 movimiento nuevo')).toBeVisible(); await expect(page.getByText('2 ya estaban importados')).toBeVisible(); await expect(row(page, /Tienda/)).toBeChecked(); expect(errors).toEqual([]);
});

test('en un dispositivo nuevo espera a tener los datos: sin ellos no sabría qué está repetido', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info); await seed(api, [{ amount: 450, date: '2026-12-21', note: 'Bar' }]); let arrive = () => {}; const wait = new Promise<void>((r) => { arrive = r; });
  await page.route('**/api/sync', async (r) => { await wait; await r.continue(); }); await page.goto('/banco'); await pick(page, 'extracto.csv', HEAD + pay('21', 'Bar Inventado', '-4.50') + pay('22', 'Tienda', '-20.00')); await expect(page.getByText('Preparando tus movimientos')).toBeVisible(); await expect(page.getByRole('checkbox')).toHaveCount(0);
  arrive(); await expect(row(page, /Bar Inventado.*Parece ya apuntado/)).not.toBeChecked(); await go(page, 1).click(); await expect(page.getByText('Queda 1 movimiento')).toBeVisible(); expect(errors).toEqual([]);
});

test('en Android, el fichero que abre otra aplicación llega a la lista, y espera a que se entre', async ({ browser }, info) => {
  const { username } = await newUser(browser, info), { page, errors } = await androidApp(browser, info), body = HEAD + pay('21', 'Bar Inventado', '-4.50') + pay('22', 'Tienda', '-20.00');
  const open = (name: string, text: string | null, error?: string) => page.evaluate((x) => (window as any).fire('file', x), { name, ...(text === null ? { error } : { data: Buffer.from(text).toString('base64') }) });
  await page.goto('/'); await expect(page.getByLabel('Usuario')).toBeVisible(); await open('extracto.csv', body); await expect(page.getByText('Entra para ver los movimientos de extracto.csv')).toBeVisible(); await expect(page).toHaveURL(/volver=%2Fbanco/); await shot(page, info, 'T33-entrar');
  await page.getByLabel('Dirección de tu servidor').fill(new URL(info.project.use.baseURL!).host); await page.getByLabel('Usuario').fill(username); await page.getByLabel('Contraseña').fill('password-1'); await page.getByRole('button', { name: 'Entrar', exact: true }).click(); await expect(page.getByText('Revolut: 2 movimientos nuevos')).toBeVisible(); await go(page, 2).click(); await expect(page.getByText('Quedan 2 movimientos')).toBeVisible();
  await open('otro.csv', HEAD + pay('24', 'Otro', '-1.00')); await expect(page.getByText('Revolut: 1 movimiento nuevo')).toBeVisible(); await open('enorme.csv', null, 'grande'); await expect(page.getByRole('alert')).toHaveText('Ese fichero es demasiado grande'); await open('roto.csv', null, 'fallo'); await expect(page.getByRole('alert')).toHaveText('No se ha podido abrir ese fichero');
  await open('vacio.csv', ''); await expect(page.getByRole('alert')).toContainText(/No se/); expect(errors).toEqual([]);
});
