import { expect, Page } from '@playwright/test';
import { today } from '../../shared/src/dates.js';
import { device, newUser, seed, settled, shot, spend, synced, test } from './helpers';

const box = (p: Page) => p.getByRole('dialog');
/** Da tiempo a que saliera, si fuera a salir. */
const never = async (p: Page) => { await expect(synced(p)).toBeVisible(); await p.waitForTimeout(400); await expect(box(p)).toHaveCount(0); };

test('sale la primera vez, en tres pasos, y no vuelve en ningún dispositivo', async ({ browser }, info) => {
  const { page, username, errors } = await newUser(browser, info, 'Oga', true); await page.goto('/');
  for (const [i, title] of ['Apunta en tres pasos', 'Todo se puede deshacer', 'También sin conexión'].entries()) {
    await expect(box(page).getByRole('heading')).toHaveText(title); await expect(box(page).getByText(`${i + 1} de 3`)).toBeVisible(); await shot(page, info, `19-tutorial-${i + 1}`);
    await page.setViewportSize({ width: 320, height: 568 }); expect(await box(page).evaluate((d) => [d, d.querySelector('.pic')!].map((x) => x.scrollWidth - x.clientWidth)), 'cabe en un móvil pequeño').toEqual([0, 0]); await page.setViewportSize(info.project.use.viewport!); await box(page).getByRole('button', { name: i < 2 ? 'Siguiente' : 'Empezar' }).click();
  }
  await expect(box(page)).toHaveCount(0); await settled(page); await page.keyboard.press('Control+z'); await expect(page.getByText('No hay nada más')).toBeVisible(); await never(page); // «Deshacer» no lo trae de vuelta
  await page.reload(); await never(page); const b = await device(browser, info, username); await b.page.goto('/'); await never(b.page); await spend(page, '5', 'Casa'); expect([...errors, ...b.errors]).toEqual([]);
});

test('se puede saltar, también con la tecla Escape y sin conexión', async ({ browser }, info) => {
  const a = await newUser(browser, info, 'Oga', true); await a.page.goto('/'); await expect(box(a.page)).toBeVisible(); await a.ctx.route('**/api/sync', (r) => r.abort()); await box(a.page).getByRole('button', { name: 'Saltar' }).click(); await expect(box(a.page)).toHaveCount(0);
  await expect(a.page.getByText(/1 pendiente/).filter({ visible: true }).first()).toBeVisible(); await a.page.reload(); await expect(a.page.getByText('Todavía no hay nada')).toBeVisible(); await a.page.waitForTimeout(400); await expect(box(a.page)).toHaveCount(0); await a.ctx.unroute('**/api/sync'); await a.page.reload(); await never(a.page);
  const b = await newUser(browser, info, 'Oga', true); await b.page.goto('/'); await box(b.page).getByRole('button', { name: 'Siguiente' }).click(); await b.page.keyboard.press('Escape'); await expect(box(b.page)).toHaveCount(0); await settled(b.page); await b.page.reload(); await never(b.page);
});

test('no molesta a quien ya tiene movimientos ni a quien entra directo a apuntar', async ({ browser }, info) => {
  const { page, api } = await newUser(browser, info, 'Oga', true); await page.goto('/nuevo/gasto'); await expect(page.getByRole('button', { name: 'Ocio', exact: true })).toBeVisible(); await expect(box(page)).toHaveCount(0);
  await seed(api, [{ amount: 100, date: today() }]); const b = await device(browser, info, (await (await api.get('/api/auth/session')).json()).user.username); await b.page.goto('/'); await expect(b.page.locator('move-row')).toHaveCount(1); await never(b.page);
});
