import { expect, Page } from '@playwright/test';
import { addDays, today } from '../../shared/src/dates.js';
import { newUser, seed, shot, spend, test } from './helpers';

const rows = (p: Page) => p.locator('move-row'); const undo = (p: Page) => p.getByRole('button', { name: 'Deshacer' }).click();
async function drag(page: Page, dx: number, dy = 0) { // dedo de verdad, con toques
  const b = (await rows(page).first().boundingBox())!, c = await page.context().newCDPSession(page), x = b.x + b.width - 40, y = b.y + b.height / 2;
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let i = 1; i <= 6; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 6, y: y + (dy * i) / 6 }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('buscar en todas las fechas y filtrar por categoría', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info), d = today(); await seed(api, [{ amount: 1250, date: d, note: 'Café con Ana' }, { amount: 900, date: addDays(d, -400), note: 'cafetera' }, { amount: 5000, date: d, category: 'cat-casa' }, { amount: 100_000, date: d, type: 'income' }]);
  await page.goto('/movimientos'); await expect(rows(page)).toHaveCount(3); const q = page.getByRole('searchbox', { name: 'Buscar' }); await q.fill('CAFE'); await expect(rows(page)).toHaveCount(2); await expect(page.getByRole('status').filter({ hasText: 'todas las fechas' })).toContainText('−21,50'); await shot(page, info, '08-buscar'); await q.fill('12,5'); await expect(rows(page)).toHaveCount(1); await q.fill('nada de esto'); await expect(page.getByText('No hay nada que coincida')).toBeVisible(); await q.fill('');
  await page.goto('/'); await page.getByRole('link', { name: /Casa.*%/ }).click(); await expect(rows(page)).toHaveCount(1); await shot(page, info, '08-filtro'); await page.getByRole('button', { name: 'Quitar filtro' }).click(); await expect(rows(page)).toHaveCount(3); await page.goBack(); await expect(rows(page)).toHaveCount(1); expect(errors).toEqual([]);
});

test('deslizar borra y se puede deshacer; a medias o en vertical, no', async ({ browser }, info) => {
  test.skip(info.project.name !== 'movil'); const { page } = await newUser(browser, info); await page.goto('/'); await spend(page, '7', 'Ocio'); await page.goto('/movimientos'); await expect(rows(page)).toHaveCount(1);
  await drag(page, -60); await expect(rows(page)).toHaveCount(1); await expect(page).toHaveURL(/movimientos$/); await drag(page, -20, -200); await expect(rows(page)).toHaveCount(1); await drag(page, -200); await expect(rows(page)).toHaveCount(0); await undo(page); await expect(rows(page)).toHaveCount(1); await rows(page).click(); await expect(page).toHaveURL(/movimiento\//);
});
test('con teclado, Suprimir borra', async ({ browser }, info) => { test.skip(info.project.name !== 'pc'); const { page } = await newUser(browser, info); await page.goto('/'); await spend(page, '7', 'Ocio'); await page.goto('/movimientos'); await rows(page).getByRole('link').focus(); await page.keyboard.press('Delete'); await expect(rows(page)).toHaveCount(0); await page.keyboard.press('Control+z'); await expect(rows(page)).toHaveCount(1); });

test('categorías: crear, cambiar, ordenar, y todo se deshace', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info); await page.goto('/ajustes'); await page.getByRole('link', { name: 'Categorías' }).click(); await expect(page.locator('.c')).toHaveCount(12); await shot(page, info, '08-categorias');
  await page.getByRole('link', { name: 'Nueva categoría' }).click(); await page.getByLabel('Nombre').fill('òcio'); await page.getByRole('button', { name: 'Guardar' }).click(); await expect(page.getByText('Ya hay una categoría con ese nombre')).toBeVisible(); await page.getByLabel('Nombre').fill('Deporte'); await expect(page.getByRole('radiogroup', { name: 'Icono' }).getByRole('radio', { name: /./ })).toHaveCount(56); await page.getByRole('radio', { name: 'Gimnasio' }).click(); await page.getByRole('radio', { name: 'Rojo' }).click(); await shot(page, info, '08-categoria'); await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.locator('.c')).toHaveCount(13); await page.getByRole('button', { name: 'Subir Deporte' }).click(); await expect(page.locator('.c').nth(11)).toContainText('Deporte'); await page.locator('body').press('Control+z'); await expect(page.locator('.c').nth(12)).toContainText('Deporte'); await page.locator('body').press('Control+z'); await expect(page.locator('.c')).toHaveCount(12); await page.locator('body').press('Control+Shift+z'); await expect(page.locator('.c')).toHaveCount(13);
  await page.getByRole('link', { name: 'Deporte' }).click(); await page.getByLabel('Nombre').fill('Gimnasio'); await page.getByRole('button', { name: 'Guardar' }).click(); await expect(page.getByRole('link', { name: 'Gimnasio' })).toBeVisible(); expect(errors).toEqual([]);
});

test('una categoría en uso se archiva; sin usar, se borra', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); await page.goto('/'); await spend(page, '7', 'Ocio'); await page.goto('/categorias'); await page.getByRole('link', { name: 'Ocio' }).click(); await expect(page.getByText('Tiene 1 movimiento.')).toBeVisible(); await page.getByRole('button', { name: 'Archivar' }).click(); await expect(page.getByRole('heading', { name: 'Archivadas' })).toBeVisible();
  await page.getByRole('link', { name: 'Ropa' }).click(); await page.getByRole('button', { name: 'Borrar' }).click(); await expect(page.getByText('Categoría borrada')).toBeVisible(); await expect(page.getByRole('link', { name: 'Ropa' })).toHaveCount(0); await page.getByRole('link', { name: 'Inicio', exact: true }).click(); await expect(rows(page)).toContainText('Ocio');
  await page.getByRole('link', { name: 'Apuntar gasto' }).click(); await expect(page.getByRole('button', { name: 'Casa' })).toBeVisible(); await expect(page.getByRole('button', { name: 'Ocio' })).toHaveCount(0); await page.goBack(); await rows(page).click(); await expect(page.getByRole('button', { name: 'Ocio' })).toHaveAttribute('aria-pressed', 'true'); await page.goto('/categorias'); await page.getByRole('button', { name: 'Recuperar' }).click(); await expect(page.getByRole('button', { name: 'Subir Ocio' })).toBeVisible();
});
