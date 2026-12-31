import { expect, Page } from '@playwright/test';
import { addDays, today } from '../../shared/src/dates.js';
import { OP_VERSION } from '../../shared/src/ops.js';
import { IDS, PLACES, Step, TourId, TOURS } from '../src/app/tour/steps';
import { amount, device, newUser, seed, settled, shot, spend, synced, test } from './helpers';

const card = (p: Page) => p.locator('tour-view .card'), next = (p: Page) => card(p).getByRole('button', { name: /^(Siguiente|Saltar|Terminar)$/ }).click();
/** Da tiempo a que saliera, si fuera a salir. */
const never = async (p: Page) => { await expect(synced(p)).toBeVisible(); await p.waitForTimeout(900); await expect(card(p)).toHaveCount(0); };
/** La tarjeta entera en pantalla y sin tapar lo que señala. */
async function fits(p: Page, title: string, over = false) {
  await expect(card(p).getByRole('heading', { name: title, exact: true })).toBeVisible(); await p.waitForTimeout(400);
  const c = (await card(p).boundingBox())!, v = p.viewportSize()!; for (const [name, ok] of [['izquierda', c.x >= 0], ['arriba', c.y >= 0], ['derecha', c.x + c.width <= v.width], ['abajo', c.y + c.height <= v.height]] as const) expect(ok, `«${title}» se sale por ${name}`).toBe(true);
  const hole = p.locator('tour-view .hole'), h = (await hole.count()) ? await hole.boundingBox() : null; if (h && !over) expect(Math.min(c.x + c.width, h.x + h.width) - Math.max(c.x, h.x) > 1 && Math.min(c.y + c.height, h.y + h.height) - Math.max(c.y, h.y) > 1, `la tarjeta tapa «${title}»`).toBe(false);
}
const LIST = [{ amount: 62_000, date: today(), tags: ['cat-casa'], note: 'Alquiler' }, { amount: 4_500, date: today(), tags: ['cat-ocio'] }, { amount: 1_280, date: today(), tags: ['cat-restaurantes'] }, { amount: 185_000, date: today(), type: 'income', tags: ['cat-nomina'] }, { amount: 50_000, date: addDays(today().slice(0, 8) + '01', -5), tags: ['cat-casa'] }];
const practice: Partial<Record<TourId, (p: Page) => Promise<void>>> = {
  inicio: async (p) => { await p.locator('ui-donut .arc').first().dispatchEvent('click'); await expect(p.locator('ui-donut .mid')).toContainText('Casa'); },
  apuntar: async (p) => { await amount(p, '12'); await expect(p.getByLabel('Importe', { exact: true })).toContainText('12'); },
  estadisticas: async (p) => { await p.locator('month-bars button').nth(-2).click(); },
};
/** Con movimientos, solo sobra el paso del rosco vacío. */
const steps = (id: TourId) => TOURS[id].slice(1).filter((s: Step) => !s.text.startsWith('Cuando apuntes algo'));

for (const id of IDS) test(`tutorial de ${PLACES[id].name}: se ofrece una vez, se recorre entero y no vuelve en ningún dispositivo`, async ({ browser }, info) => {
  test.slow(); const { page, api, username, errors } = await newUser(browser, info, 'Oga', true); await seed(api, LIST); await page.goto(PLACES[id].url);
  await fits(page, TOURS[id][0].title); await shot(page, info, `T31-${id}-0`); await card(page).getByRole('button', { name: 'Enséñame' }).click();
  for (const [i, s] of steps(id).entries()) {
    await fits(page, s.title); await expect(card(page).getByText(`${i + 1} de ${steps(id).length}`)).toBeVisible(); await expect(page.locator('tour-view .hole')).toHaveCount(s.at ? 1 : 0); if (!i || s.goal) await shot(page, info, `T31-${id}-${i + 1}`);
    if (s.goal) { await practice[id]!(page); await expect(card(page).getByText(s.done!)).toBeVisible(); await expect(card(page).getByRole('heading')).not.toHaveText(s.title, { timeout: 8_000 }); continue; } // avanza solo
    await next(page);
  }
  await expect(card(page)).toHaveCount(0); if (id !== 'apuntar') await settled(page); else await expect(page.getByLabel('Importe', { exact: true })).toHaveText('0€');
  await page.reload(); if (id === 'apuntar') { await page.waitForTimeout(1500); await expect(card(page)).toHaveCount(0); } else await never(page);
  const b = await device(browser, info, username); await b.page.goto('/'); await settled(b.page); if (id === 'inicio') await never(b.page); else await expect(card(b.page).getByRole('heading')).toHaveText(TOURS.inicio[0].title); // el de otra pantalla sí se ofrece
  const s = await (await api.post('/api/sync', { data: { v: OP_VERSION, device: 'mirartutorial', cursor: null, groups: [] } })).json(); expect(s.snapshot.filter((r: { entity: string }) => r.entity === 'movement').length, 'practicar no guarda nada').toBe(LIST.length); expect([...errors, ...b.errors]).toEqual([]);
});

test('una cuenta nueva no ve pasos de lo que aún no tiene, y al practicar no se mide el uso', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info, 'Oga', true); await page.goto('/'); await card(page).getByRole('button', { name: 'Enséñame' }).click(); await next(page); await expect(card(page)).toContainText('Cuando apuntes algo'); await expect(card(page).getByText('Pruébalo ahora')).toHaveCount(0); await next(page); await next(page); await fits(page, 'Todo se puede deshacer'); await page.keyboard.press('Escape'); await expect(card(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'Apuntar gasto' }).click(); await expect(card(page)).toBeVisible(); const drafts = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('.uso.')).length);
  await card(page).getByRole('button', { name: 'Enséñame' }).click(); await fits(page, 'Escribe el importe'); expect(await drafts()).toBe(0); await amount(page, '9'); await page.keyboard.press('Escape'); await expect(card(page)).toHaveCount(0); await expect(page).toHaveURL(/nuevo/); await expect(page.getByLabel('Importe', { exact: true })).toHaveText('0€'); await expect.poll(drafts).toBe(1);
  await amount(page, '5'); await page.getByRole('button', { name: 'Casa', exact: true }).click(); await expect(page.locator('move-row')).toHaveCount(1); await expect(page.locator('move-row')).toContainText('5,00'); expect(errors).toEqual([]);
});

test('se rechaza uno, o todos, también sin conexión; «Deshacer» no los trae de vuelta', async ({ browser }, info) => {
  const { page, ctx, username, errors } = await newUser(browser, info, 'Oga', true); await page.goto('/'); await card(page).getByRole('button', { name: 'Ahora no' }).click(); await expect(card(page)).toHaveCount(0); await settled(page); await page.keyboard.press('Control+z'); await expect(page.getByText('No hay nada más')).toBeVisible(); await page.reload(); await never(page);
  await page.getByRole('link', { name: 'Movimientos', exact: true }).click(); await expect(card(page)).toContainText(TOURS.movimientos[0].title); await ctx.route('**/api/sync', (r) => r.abort()); await card(page).getByRole('button', { name: 'No ofrecer más tutoriales' }).click(); await expect(card(page)).toHaveCount(0); await expect(page.getByText(/1 pendiente/).filter({ visible: true }).first()).toBeVisible(); await ctx.unroute('**/api/sync');
  await page.reload(); await never(page); for (const n of ['Estadísticas', 'Ajustes', 'Inicio']) { await page.getByRole('link', { name: n, exact: true }).click(); await never(page); }
  const b = await device(browser, info, username); await b.page.goto('/estadisticas'); await never(b.page); await b.page.goto('/'); await spend(b.page, '5', 'Casa'); expect([...errors, ...b.errors]).toEqual([]);
});

test('se repite desde Ajustes, y mientras tanto lo de detrás no se toca', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info); await page.goto('/ajustes'); await never(page); await page.getByRole('button', { name: 'Ajustes', exact: true }).click(); await fits(page, 'Colores'); expect(await page.evaluate(() => { document.querySelector<HTMLElement>('[href="/tags"]')!.focus(); return document.activeElement?.closest('page-settings') ?? null; })).toBeNull();
  await page.keyboard.press('g'); await expect(page).toHaveURL('/ajustes'); await card(page).getByRole('button', { name: 'Siguiente' }).click(); await fits(page, 'Tags'); await card(page).getByRole('button', { name: 'Atrás' }).click(); await fits(page, 'Colores'); expect(await page.evaluate(() => (window as any).ogaBack())).toBe('hecho'); await expect(card(page)).toHaveCount(0); await expect(page).toHaveURL('/ajustes'); // el «atrás» de Android
  await page.getByRole('button', { name: 'Apuntar', exact: true }).click(); await expect(page).toHaveURL('/nuevo/gasto'); await fits(page, 'Escribe el importe'); await card(page).getByRole('button', { name: 'Cerrar el tutorial' }).click(); await expect(card(page)).toHaveCount(0); expect(errors).toEqual([]);
});

test('no interrumpe a quien ya está apuntando ni sale al modificar', async ({ browser }, info) => {
  const { page, api, ctx } = await newUser(browser, info, 'Oga', true); await seed(api, [{ amount: 100, date: today() }]); await page.goto('/'); await card(page).getByRole('button', { name: 'Ahora no' }).click(); await settled(page);
  let go = () => {}; const slow = new Promise<void>((r) => { go = r; }); await ctx.route('**/api/sync', async (r) => { await slow; await r.continue(); }); await page.goto('/nuevo/gasto'); await amount(page, '7'); go(); await page.waitForTimeout(1500); await expect(card(page)).toHaveCount(0); await page.getByRole('button', { name: 'Ocio', exact: true }).click(); await expect(page.locator('move-row')).toHaveCount(2);
  await page.locator('move-row').first().getByRole('link').click(); await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible(); await page.waitForTimeout(1200); await expect(card(page)).toHaveCount(0);
});

test('cabe en un móvil pequeño', async ({ browser }, info) => {
  test.skip(info.project.name === 'pc'); const { page, api } = await newUser(browser, info); await seed(api, LIST); await page.setViewportSize({ width: 320, height: 568 }); await page.goto('/ajustes'); await settled(page);
  for (const id of ['inicio', 'apuntar', 'ajustes'] as const) { await page.goto('/ajustes'); await page.getByRole('button', { name: PLACES[id].name, exact: true }).click(); for (const s of steps(id)) { await fits(page, s.title, true); await next(page); } await expect(card(page)).toHaveCount(0); }
});
