import { expect, Page, test } from '@playwright/test';
import { today } from '../../shared/src/dates.js';
import { amount, device, newUser, seed, settled, shot, spend } from './helpers';

const line = (p: Page, n: string) => p.locator('.b', { hasText: n });
async function limit(page: Page, name: string, v: string) { await line(page, name).getByRole('button').first().click(); await page.getByLabel('Límite al mes (€)').fill(v); await page.getByRole('button', { name: 'Guardar' }).click(); }

test('poner un límite y avisar al acercarse y al pasarse', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info); await page.goto('/ajustes'); await settled(page); await page.getByRole('link', { name: 'Presupuestos' }).click(); await limit(page, 'Ocio', 'nada'); await expect(page.getByText('no es un importe válido')).toBeVisible(); await page.getByLabel('Límite al mes (€)').fill('100'); await page.getByRole('button', { name: 'Guardar' }).click(); await expect(page.getByText('Límite de Ocio: 100,00 € al mes')).toBeVisible(); await expect(line(page, 'Ocio')).toContainText('Quedan 100,00 € de 100,00 €');
  await page.getByRole('link', { name: 'Inicio', exact: true }).click(); await spend(page, '70', 'Ocio'); await page.getByRole('link', { name: 'Apuntar gasto' }).click(); await amount(page, '15,50'); await page.getByRole('button', { name: 'Ocio', exact: true }).click(); await expect(page.getByText('Gasto de 15,50 € guardado. Ocio: quedan 14,50 € este mes')).toBeVisible();
  await expect(page.locator('.cats li', { hasText: 'Ocio' })).toContainText('Quedan 14,50 €'); await page.getByRole('link', { name: 'Apuntar gasto' }).click(); await amount(page, '20'); await page.getByRole('button', { name: 'Ocio', exact: true }).click(); await expect(page.getByText('Ocio: te pasas 5,50 € este mes')).toBeVisible(); await expect(page.locator('.cats li', { hasText: 'Ocio' })).toContainText('Te pasas 5,50 €'); await shot(page, info, '14-inicio');
  await page.getByRole('radio', { name: 'Semana' }).click(); await expect(page.locator('budget-bar')).toHaveCount(0); await page.getByRole('radio', { name: 'Mes' }).click(); await settled(page); await page.goto('/presupuestos'); await limit(page, 'Casa', '600'); await expect(page.getByLabel('Este mes')).toContainText('105,50 € de 700,00 €'); await expect(page.locator('.b').first()).toContainText('Ocio'); await shot(page, info, '14-presupuestos');
  await line(page, 'Ocio').getByRole('button').first().click(); await page.getByRole('button', { name: 'Quitar' }).click(); await expect(line(page, 'Ocio')).toContainText('Sin límite'); await page.getByRole('button', { name: 'Deshacer' }).click(); await expect(line(page, 'Ocio')).toContainText('Te pasas'); expect(errors).toEqual([]);
});

test('dos dispositivos ponen límite a lo mismo: queda uno', async ({ browser }, info) => {
  const a = await newUser(browser, info), b = await device(browser, info, a.username); await seed(a.api, [{ amount: 9000, date: today(), category: 'cat-casa' }]); for (const d of [a, b]) { await d.page.goto('/presupuestos'); await settled(d.page); await expect(line(d.page, 'Casa')).toBeVisible(); await d.ctx.setOffline(true); }
  await limit(a.page, 'Casa', '100'); await expect(line(a.page, 'Casa')).toContainText('Quedan 10,00'); await limit(b.page, 'Casa', '200'); await expect(line(b.page, 'Casa')).toContainText('Quedan 110,00'); await a.ctx.setOffline(false); await a.page.reload(); await settled(a.page); await b.ctx.setOffline(false); await b.page.reload(); await settled(b.page); await a.page.reload(); await expect(line(a.page, 'Casa')).toContainText('Quedan 110,00'); await expect(line(b.page, 'Casa')).toContainText('Quedan 110,00');
});
