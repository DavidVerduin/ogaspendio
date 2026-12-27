import { expect } from '@playwright/test';
import { amount, device, newUser, online, seed, shot, spend, synced, test } from './helpers';
import { today } from '../../shared/src/dates.js';

test('deshacer un cambio hecho en otro dispositivo', async ({ browser }, info) => {
  const a = await newUser(browser, info), b = await device(browser, info, a.username); await a.page.goto('/'); await spend(a.page, '12', 'Casa'); await expect(synced(a.page)).toBeVisible(); await a.page.locator('move-row').getByRole('link').click(); await amount(a.page, '15'); await a.page.getByRole('button', { name: 'Guardar cambios' }).click(); await expect(a.page.locator('move-row')).toContainText('15,00'); await expect(synced(a.page)).toBeVisible();
  await b.page.goto('/ajustes'); await b.page.getByRole('link', { name: 'Histórico de cambios' }).click(); const row = b.page.locator('article', { hasText: 'Importe: 12,00 € → 15,00 €' }); await expect(row).toContainText('Gasto de Casa modificado'); await expect(row).toContainText(/Linux|Mac|iPhone/); await shot(b.page, info, '10-historico'); await row.getByRole('button', { name: /Deshacer/ }).click(); await expect(row).toContainText('deshecho'); await expect(row.getByRole('button')).toHaveCount(0); await expect(b.page.locator('article')).toHaveCount(4); /* con el tutorial visto */
  await b.page.goto('/'); await expect(b.page.locator('move-row')).toContainText('12,00'); await expect(synced(b.page)).toBeVisible(); await a.page.reload(); await expect(a.page.locator('move-row')).toContainText('12,00'); expect([...a.errors, ...b.errors]).toEqual([]);
});

test('importación de otro dispositivo: se deshace entera aunque aquí no esté', async ({ browser }, info) => {
  const { page, api } = await newUser(browser, info); await seed(api, Array.from({ length: 30 }, (_, i) => ({ amount: i + 1, date: today() }))); await page.goto('/historico'); await page.getByRole('button', { name: 'Deshacer: 30 movimientos creados' }).click(); await expect(page.locator('article').first()).toContainText('30 movimientos borrados'); await page.goto('/'); await expect(page.getByText('Todavía no hay nada')).toBeVisible();
});

test('mismo campo a la vez: avisa y se recupera el valor descartado', async ({ browser }, info) => {
  const a = await newUser(browser, info), b = await device(browser, info, a.username); await a.page.goto('/'); await spend(a.page, '10', 'Casa'); await expect(synced(a.page)).toBeVisible(); await b.page.goto('/'); await expect(b.page.locator('move-row')).toHaveCount(1); await a.page.waitForLoadState('networkidle'); await b.page.waitForLoadState('networkidle'); await a.ctx.setOffline(true); await b.ctx.setOffline(true);
  for (const [d, n] of [[a, '11'], [b, '22']] as const) { await d.page.locator('move-row').getByRole('link').click(); await amount(d.page, n); await d.page.getByRole('button', { name: 'Guardar cambios' }).click(); await expect(d.page.locator('move-row')).toContainText(`${n},00`); }
  await online(b); await expect(synced(b.page)).toBeVisible(); await online(a); await expect(synced(a.page)).toBeVisible(); await expect(a.page.locator('move-row')).toContainText('22,00'); const n = a.page.getByRole('link', { name: 'Un cambio coincidió con otro' }); await expect(n).toBeVisible(); await n.click();
  await expect(a.page.getByText('quedó 22,00 € y se descartó 11,00 €')).toBeVisible(); await shot(a.page, info, '10-conflicto'); await a.page.getByRole('button', { name: 'Usar 11,00 €' }).click(); await expect(a.page.getByText('Valor recuperado')).toBeVisible(); await expect(a.page.getByRole('button', { name: 'Usar 11,00 €' })).toHaveCount(0); await a.page.getByRole('link', { name: 'Inicio', exact: true }).click(); await expect(a.page.locator('move-row')).toContainText('11,00'); await expect(n).toHaveCount(0);
});

test('un cambio rechazado se enseña y se puede reintentar o descartar', async ({ browser }, info) => {
  const { page, ctx } = await newUser(browser, info); await page.goto('/'); await expect(synced(page)).toBeVisible(); let bad = true;
  await ctx.route('**/api/sync', async (r) => { const body = r.request().postDataJSON(); if (!bad || !body.groups.length) return r.continue(); const res = await r.fetch({ postData: { ...body, groups: [] } }), j = await res.json(); j.acks = body.groups.map((g: any) => ({ group: g.group, error: 'No cabe' })); await r.fulfill({ response: res, json: j }); });
  await spend(page, '8', 'Ocio'); await spend(page, '9', 'Ropa'); await page.getByRole('link', { name: '2 cambios no se han podido guardar' }).click(); await expect(page.getByText('No cabe')).toHaveCount(2); await shot(page, info, '10-problemas'); bad = false; await page.getByRole('button', { name: 'Reintentar' }).first().click(); await expect(page.getByText('No cabe')).toHaveCount(1); await page.getByRole('button', { name: 'Descartar' }).click(); await expect(page.getByText('Con problemas')).toHaveCount(0); await page.getByRole('link', { name: 'Inicio', exact: true }).click(); await expect(page.locator('move-row')).toHaveCount(1); await expect(page.locator('move-row')).toContainText('8,00');
});

test('sin red se ve lo de este dispositivo; con muchos, por páginas', async ({ browser }, info) => {
  const { page, ctx, api } = await newUser(browser, info, 'Oga', true); for (let i = 0; i < 45; i++) await seed(api, [{ amount: 100 + i, date: today() }]); await page.goto('/historico'); await expect(page.locator('article')).toHaveCount(40); await page.getByRole('button', { name: 'Ver más' }).click(); await expect(page.locator('article')).toHaveCount(45); await expect(page.getByRole('button', { name: 'Ver más' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Inicio', exact: true }).click(); await page.waitForLoadState('networkidle'); await ctx.setOffline(true); await spend(page, '3', 'Ocio'); await page.getByRole('link', { name: 'Ajustes' }).click(); await page.getByRole('link', { name: 'Histórico de cambios' }).click(); await expect(page.getByText('Sin conexión: solo se ve')).toBeVisible(); await expect(page.locator('article')).toHaveCount(1); await expect(page.locator('article')).toContainText('pendiente de enviar');
});
