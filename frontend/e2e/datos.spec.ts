import fs from 'node:fs';
import { expect, Page } from '@playwright/test';
import { device, newUser, shot, synced, test } from './helpers';

const pick = (p: Page, body: string | Buffer, name = 'monefy.csv') => p.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(body as string) });
const CSV = "date,account,category,amount,currency,converted amount,currency,description\n24/12/2026,Banco,To 'Efectivo',-50,EUR,-50,EUR,\n24/12/2026,Efectivo,From 'Banco',50,EUR,50,EUR,\n26/12/2026,Efectivo,Casa,\"-1,234.56\",EUR,\"-1,234.56\",EUR,alquiler\n25/12/2026,Banco,Nómina,2000,EUR,2000,EUR,\n23/12/2026,Efectivo,Food,-3.5,EUR,-3.5,EUR,pan\nmal,Efectivo,Food,-3.5,EUR,-3.5,EUR,pan\n";

test('importar enseña antes qué hará, no duplica y se deshace entero', async ({ browser }, info) => {
  const { page, username, errors } = await newUser(browser, info); await page.clock.setFixedTime(new Date('2026-12-26T12:00:00+01:00')); await page.goto('/datos'); await page.waitForLoadState('networkidle'); await pick(page, 'nombre,edad\nAna,3'); await expect(page.getByRole('alert')).toContainText('falta la columna «fecha»');
  await pick(page, CSV); await expect(page.getByText('3 movimientos nuevos')).toBeVisible(); await expect(page.getByText('Se creará 1 tag.')).toBeVisible(); await expect(page.getByText('1 traspaso entre cuentas no entra')).toBeVisible(); await expect(page.getByText('1 fila no se puede leer')).toBeVisible(); await shot(page, info, '11-importar'); await page.getByRole('button', { name: 'Importar', exact: true }).click(); await expect(page.locator('move-row')).toHaveCount(3); await expect(page.locator('.count')).toContainText('+761,94'); await expect(synced(page)).toBeVisible();
  const b = await device(browser, info, username); await b.page.goto('/datos'); await expect(b.page.getByText('Exportar 3 movimientos')).toBeVisible(); await pick(b.page, CSV); await expect(b.page.getByText('3 ya estaban importados')).toBeVisible(); await expect(b.page.getByRole('button', { name: 'Importar', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Deshacer' }).click(); await expect(page.locator('move-row')).toHaveCount(0); await page.goto('/tags'); await expect(page.locator('.c')).toHaveCount(12); expect(errors).toEqual([]);
});

test('exportar y volver a importar con otro usuario', async ({ browser }, info) => {
  const a = await newUser(browser, info); await a.page.goto('/datos'); await a.page.waitForLoadState('networkidle'); await pick(a.page, CSV); await a.page.getByRole('button', { name: 'Importar', exact: true }).click(); await expect(a.page).toHaveURL(/movimientos/); await a.page.goto('/datos'); const [d] = await Promise.all([a.page.waitForEvent('download'), a.page.getByRole('button', { name: 'Exportar 3 movimientos' }).click()]); expect(d.suggestedFilename()).toMatch(/^ogaspendio-\d{4}-\d\d-\d\d\.csv$/); const file = fs.readFileSync(await d.path(), 'utf8'); expect(file).toContain('2026-12-26;gasto;Casa;-1234,56;alquiler;');
  const b = await newUser(browser, info); await b.page.goto('/datos'); await b.page.waitForLoadState('networkidle'); await pick(b.page, file); await expect(b.page.getByText('3 movimientos nuevos')).toBeVisible();
});

test('fechas dudosas y codificación antigua', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); await page.goto('/datos'); await page.waitForLoadState('networkidle'); await pick(page, Buffer.from('fecha;categoría;importe\n01/02/2026;Educación;-1,50', 'latin1')); await expect(page.getByText('1 feb 2026').first()).toBeVisible(); await page.getByLabel('Mes/día/año').check(); await expect(page.getByText('2 ene 2026').first()).toBeVisible(); await page.getByRole('button', { name: 'Importar', exact: true }).click(); await expect(page).toHaveURL(/movimientos/); await page.goto('/tags'); await expect(page.getByRole('link', { name: 'Educación' })).toBeVisible();
});

test('una importación grande no bloquea y llega al otro dispositivo', async ({ browser }, info) => {
  test.skip(info.project.name !== 'movil'); const { page, username } = await newUser(browser, info); await page.goto('/datos'); await page.waitForLoadState('networkidle'); await pick(page, 'fecha;categoría;importe\n' + Array.from({ length: 5000 }, (_, i) => `2026-0${(i % 9) + 1}-${10 + (i % 18)};Casa;-${i + 1},00`).join('\n')); const t = Date.now(); await page.getByRole('button', { name: 'Importar', exact: true }).click(); await expect(page).toHaveURL(/movimientos/, { timeout: 15_000 }); console.log('importar 5000:', Date.now() - t, 'ms'); await expect(synced(page)).toBeVisible({ timeout: 20_000 });
  const b = await device(browser, info, username); await b.page.goto('/datos'); await expect(b.page.getByText('Exportar 5000 movimientos')).toBeVisible({ timeout: 15_000 }); await b.page.goto('/historico'); await expect(b.page.getByText('5000 movimientos creados')).toBeVisible();
});
