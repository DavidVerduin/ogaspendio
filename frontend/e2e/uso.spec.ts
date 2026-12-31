import { expect, Page } from '@playwright/test';
import { amount, newUser, settled, shot, spend, synced, test } from './helpers';

/** Recoge lo que la aplicación envía al servidor de verdad. */
function listen(page: Page) { const items: any[] = [], bodies: string[] = []; page.on('request', (r) => { if (r.url().endsWith('/api/usage')) { bodies.push(r.postData()!); items.push(...r.postDataJSON().items); } }); return { items, bodies }; }
const steps = (x: any) => x.steps.map((s: any) => `${s.c}:${s.a}${s.n > 1 ? '×' + s.n : ''}`);

test('un recorrido deja exactamente sus pasos y tiempos, sin nada de lo escrito', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info); await page.addInitScript(() => { let t = 0; performance.now = () => t; (window as any).avanza = (ms: number) => { t += ms; }; }); const pass = (ms: number) => page.evaluate((n) => (window as any).avanza(n), ms); const { items, bodies } = listen(page); await page.goto('/'); await expect(synced(page)).toBeVisible();
  await page.getByRole('link', { name: 'Apuntar gasto' }).click(); await expect(page.getByRole('button', { name: 'Ocio' })).toBeVisible(); await pass(1000); await amount(page, '47'); await pass(500); await amount(page, '+1'); await page.getByRole('button', { name: 'Borrar cifra' }).click(); await amount(page, '2');
  await page.getByLabel('Nota').fill('secreto'); await page.getByLabel('Nota').blur(); await page.getByLabel('Cuenta').selectOption('Tarjeta'); await pass(2000); await page.getByRole('button', { name: 'Ocio' }).click(); await expect.poll(() => items.length).toBe(1);
  const x = items[0]; expect(steps(x)).toEqual(['cifra:tap×2', 'calculo:tap', 'cifra:tap', 'borrar:tap', 'cifra:tap', 'nota:fill', 'cuenta:fill', 'categoria:fill']); expect(x.steps.map((s: any) => s.t)).toEqual([1000, 1500, 1500, 1500, 1500, 1500, 1500, 3500]);
  expect(x).toMatchObject({ mode: 'create', type: 'expense', origin: 'inicio', result: 'saved', ms: 3500, online: true, device: info.project.name === 'pc' ? 'ordenador' : 'movil' }); expect(x.version).toMatch(/^\d{4}\.\d\d\.\d\d$/); expect(bodies.join().replaceAll(x.id, '')).not.toMatch(/secreto|Ocio|Tarjeta|cat-|cuenta-|47|49/); expect(errors).toEqual([]);
});

test('modificar, cancelar, borrar, deshacer y corregir', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); const { items } = listen(page); await page.goto('/'); const closed = page.waitForEvent('requestfinished', { predicate: (r) => r.url().endsWith('/api/usage') }); await spend(page, '5', 'Casa'); await closed; await page.getByRole('button', { name: 'Deshacer' }).click(); await expect.poll(() => items.length).toBe(2); expect(items[1]).toEqual({ id: items[0].id, after: 'undone' });
  await spend(page, '6', 'Ropa'); await page.locator('move-row').getByRole('link', { name: /Ropa/ }).click(); await page.getByRole('button', { name: 'Cerrar', exact: true }).click(); await expect.poll(() => items.length).toBe(4); expect(items[3]).toMatchObject({ mode: 'edit', result: 'cancelled', steps: [] });
  await page.locator('move-row').getByRole('link', { name: /Ropa/ }).click(); await page.getByLabel('Nota').fill('x'); await page.getByRole('button', { name: 'Guardar cambios' }).click(); await expect.poll(() => items.length).toBe(6); expect(steps(items.find((i) => i.mode === 'edit' && i.result === 'saved'))).toEqual(['nota:fix', 'guardar:tap']); expect(items.slice(4)).toContainEqual({ id: items[2].id, after: 'corrected' });
  await page.locator('move-row').getByRole('link', { name: /Ropa/ }).click(); await page.getByRole('button', { name: 'Borrar', exact: true }).click(); await expect.poll(() => items.some((i) => i.result === 'deleted')).toBe(true);
  await page.getByRole('link', { name: 'Apuntar gasto' }).click(); await page.goBack(); await expect.poll(() => items.filter((i) => i.result === 'cancelled').length).toBe(2);
});

test('sin conexión se guarda y se envía después; un fallo del servidor no estorba al apuntar', async ({ browser }, info) => {
  const { page, ctx, errors } = await newUser(browser, info); const { items } = listen(page); await page.goto('/'); await expect(synced(page)).toBeVisible(); await page.waitForLoadState('networkidle'); await ctx.route('**/api/usage', (r) => r.fulfill({ status: 500, body: '{}' })); const failed = page.waitForResponse((r) => r.url().endsWith('/api/usage') && r.status() === 500); await spend(page, '5', 'Casa'); await failed;
  // Primero se corta la red: al salir de la pantalla se intenta otra vez, y sin el fallo ni el corte el primero se enviaría ya.
  await ctx.setOffline(true); await ctx.unroute('**/api/usage'); await spend(page, '6', 'Ocio'); items.length = 0; await ctx.setOffline(false); await page.evaluate(() => dispatchEvent(new Event('online'))); await expect.poll(() => new Set(items.map((i) => i.id)).size).toBe(2); await expect(synced(page)).toBeVisible(); expect(errors).toEqual([]);
});

test('se puede desactivar, y entonces no se envía nada', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); const { items } = listen(page); await page.goto('/cuenta'); await expect(page.getByText('Nunca guarda importes')).toBeVisible(); await shot(page, info, '16-cuenta'); const box = page.getByLabel('Medir cómo uso la aplicación'); await expect(box).toBeChecked(); const toggle = async (v: boolean) => { await box.setChecked(v); await settled(page); }; await toggle(false); await page.goto('/'); await expect(synced(page)).toBeVisible(); await spend(page, '5', 'Casa'); await page.waitForTimeout(500); expect(items).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('.uso.')))).toEqual([]); await page.goto('/cuenta'); await expect(box).not.toBeChecked(); await toggle(true); await page.goto('/'); await spend(page, '5', 'Casa'); await expect.poll(() => items.length).toBe(1);
});
