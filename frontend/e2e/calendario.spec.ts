import { expect, Page } from '@playwright/test';
import { amount, newUser, pickDate, seed, settled, shot, spend, synced, test } from './helpers';

const NOW = new Date('2026-12-16T12:00:00+01:00'), box = (p: Page) => p.getByRole('dialog', { name: 'Fecha' }), day = (p: Page, d: string) => box(p).locator(`[data-day="${d}"]`), field = (p: Page) => p.getByRole('button', { name: 'Fecha: ' });
const LIST = [{ amount: 8_249, date: '2026-12-15' }, { amount: 54_000, date: '2026-12-02' }, { amount: 1_500, date: '2026-12-09' }, { amount: 2_750, date: '2026-12-05' }, { amount: 900, date: '2026-11-28' }, { amount: 7_000, date: '2026-11-20' }, { amount: 4_000, date: '2026-12-12' }, { amount: 300, date: '2026-12-14' }, { amount: 12_000, date: '2026-10-03' }, { amount: 1_000, date: '2021-03-08' }];
const start = async (page: Page, api: any) => { await page.clock.setFixedTime(NOW); await seed(api, LIST); await page.goto('/nuevo/gasto'); await expect(page.getByRole('button', { name: 'Ocio', exact: true })).toBeVisible(); };

test('ayer es un toque, y otro día dos; se cambia de mes desplazando', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info); await start(page, api); await expect(field(page)).toHaveText('Hoy'); await shot(page, info, '29-apuntar'); await page.getByRole('button', { name: 'Día anterior' }).click(); await expect(field(page)).toHaveText('Ayer'); await page.getByRole('button', { name: 'Día siguiente' }).click(); await expect(field(page)).toHaveText('Hoy');
  await field(page).click(); await expect(box(page).locator('.title b')).toHaveText('Diciembre 2026'); await expect(box(page).locator('.title small')).toHaveText(/707,99\s€ gastados/); await expect(day(page, '2026-12-16')).toBeFocused(); await expect(day(page, '2026-12-15')).toHaveAccessibleName('martes, 15 de diciembre de 2026, 82,49 € gastados'); await page.waitForTimeout(300); await shot(page, info, '29-calendario');
  // Con la rueda o con el dedo, hacia atrás: los meses pasan sin botones y lo que se pinta no crece.
  const tape = box(page).getByRole('grid'), b = (await tape.boundingBox())!; if (info.project.name === 'pc') { await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.wheel(0, -520); } else await tape.evaluate((e) => e.scrollBy(0, -520));
  await expect(box(page).locator('.title b')).toHaveText(/^(Septiembre|Octubre) 2026$/); expect(await box(page).getByRole('row').count()).toBeLessThan(30); await box(page).getByRole('button', { name: 'Hoy', exact: true }).click(); await expect(box(page).locator('.title b')).toHaveText('Diciembre 2026'); await expect(box(page).getByRole('button', { name: 'Hoy', exact: true })).toHaveCount(0);
  await day(page, '2026-12-05').click(); await expect(box(page)).toHaveCount(0); await expect(field(page)).toHaveText(/^sáb, 5 dic$/); await amount(page, '7'); await page.getByRole('button', { name: 'Ocio', exact: true }).click(); await expect(page.getByText('guardado · 5 dic')).toBeVisible(); await settled(page); expect(errors).toEqual([]);
});

test('a otro año se llega desde el nombre del mes', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info); await start(page, api); await field(page).click(); await box(page).locator('.title').click(); await expect(box(page).getByRole('region', { name: '2026' })).toBeInViewport(); await page.waitForTimeout(300); await shot(page, info, '29-anios'); await box(page).getByRole('button', { name: 'marzo de 2021', exact: true }).click();
  await expect(box(page).locator('.title b')).toHaveText('Marzo 2021'); await expect(day(page, '2021-03-08')).toBeInViewport(); await day(page, '2021-03-08').click(); await expect(field(page)).toHaveText('8 mar 21'); await expect(field(page)).toHaveAccessibleName('Fecha: 8 mar 21');
  await pickDate(page, 'Fecha', '2027-02-28'); await expect(field(page)).toHaveText('28 feb 27'); expect(errors).toEqual([]);
});

test('con el teclado, y Escape cierra solo el calendario', async ({ browser }, info) => {
  test.skip(info.project.name === 'movil'); const { page, api } = await newUser(browser, info); await start(page, api); await field(page).focus(); await page.keyboard.press('Enter'); await expect(day(page, '2026-12-16')).toBeFocused();
  for (const [k, d] of [['ArrowLeft', '2026-12-15'], ['ArrowUp', '2026-12-08'], ['Home', '2026-12-07'], ['End', '2026-12-13'], ['ArrowRight', '2026-12-14'], ['ArrowDown', '2026-12-21'], ['PageUp', '2026-11-21'], ['PageUp', '2026-10-21'], ['PageDown', '2026-11-21'], ['Shift+PageUp', '2025-11-21'], ['Shift+PageDown', '2026-11-21']]) { await page.keyboard.press(k); await expect(day(page, d), k).toBeFocused(); await expect(day(page, d)).toBeInViewport(); }
  await page.keyboard.type('5'); await page.keyboard.press('Escape'); await expect(box(page)).toHaveCount(0); await expect(page).toHaveURL(/nuevo/); await expect(page.getByRole('status', { name: 'Importe' })).toHaveText('0€'); await field(page).click(); await expect(day(page, '2026-12-16')).toBeFocused(); await page.keyboard.press('ArrowLeft'); await expect(day(page, '2026-12-15')).toBeFocused(); await page.keyboard.press('Enter'); await expect(field(page)).toHaveText('Ayer'); await expect(field(page)).toHaveAccessibleName('Fecha: Ayer, martes, 15 de diciembre de 2026');
});

test('cabe en un móvil pequeño, y cambiar de día no pasa por el calendario del navegador', async ({ browser }, info) => {
  const { page, api } = await newUser(browser, info); await start(page, api); await page.setViewportSize({ width: 320, height: 568 }); await shot(page, info, '29-pequeno'); await field(page).click(); await expect(day(page, '2026-12-16')).toBeFocused(); const d = (await box(page).boundingBox())!; expect(d.x).toBeGreaterThanOrEqual(0); expect(d.x + d.width).toBeLessThanOrEqual(320); expect(d.y).toBeGreaterThanOrEqual(0);
  await page.waitForTimeout(300); await shot(page, info, '29-pequeno-abierto'); await page.mouse.click(5, 5); await expect(box(page)).toHaveCount(0); for (const u of ['/nuevo/gasto', '/recurrentes/nuevo']) { await page.goto(u); await expect(page.getByRole('button', { name: /^(Fecha|Primera vez): / })).toBeVisible(); await expect(page.locator('input[type=date]')).toHaveCount(0); }
  await page.goto('/'); await spend(page, '3', 'Ocio'); await expect(synced(page)).toBeVisible();
});
