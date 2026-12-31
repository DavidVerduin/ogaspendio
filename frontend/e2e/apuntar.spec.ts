import { expect } from '@playwright/test';
import { amount, device, newUser, online, settled, shot, spend, synced, test } from './helpers';

test('un gasto en tres pasos, y deshacerlo desde el aviso', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info); await page.goto('/'); await expect(page.getByText('Todavía no hay nada')).toBeVisible();
  let taps = 0; await page.exposeFunction('tapped', () => { taps++; }); await page.evaluate(() => document.addEventListener('click', () => (window as any).tapped(), true));
  await page.getByRole('link', { name: 'Apuntar gasto' }).click(); await amount(page, '9'); expect(await page.locator('.cats button > span').evaluateAll((l) => l.filter((x) => x.scrollWidth > x.clientWidth).map((x) => x.textContent))).toEqual([]); await shot(page, info, '06-apuntar'); await page.getByRole('button', { name: 'Supermercado' }).click();
  await expect(page.locator('move-row').getByRole('link', { name: /Supermercado.*−9,00/ })).toBeVisible(); expect(taps).toBe(3); await shot(page, info, '06-inicio');
  await page.getByRole('button', { name: 'Deshacer' }).click(); await expect(page.getByText('Todavía no hay nada')).toBeVisible();
  await page.getByRole('button', { name: 'Rehacer' }).click(); await expect(page.locator('move-row').getByRole('link', { name: /Supermercado/ })).toBeVisible(); await expect(synced(page)).toBeVisible(); expect(errors).toEqual([]);
});

test('nota, fecha, cuenta e ingreso', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); await page.clock.setFixedTime(new Date('2026-12-16T12:00:00+01:00')); await page.goto('/'); await page.getByRole('link', { name: 'Apuntar ingreso' }).click(); await amount(page, '1300,5');
  await page.getByLabel('Fecha').fill('2026-01-31'); await page.getByLabel('Cuenta').selectOption('Tarjeta'); await page.getByLabel('Nota').fill('Enero'); await page.getByRole('button', { name: 'Nómina' }).click();
  await expect(page.getByText('guardado · 31 ene')).toBeVisible(); await page.getByRole('radio', { name: 'Año' }).click(); // en otro mes: el aviso dice dónde ha quedado
  await expect(page.locator('move-row').getByRole('link', { name: /Nómina Enero · Tarjeta \+1\.300,50/ })).toBeVisible();
  await page.getByRole('link', { name: 'Apuntar gasto' }).click(); await expect(page.getByLabel('Cuenta')).toHaveValue('cuenta-tarjeta'); // recuerda la última cuenta
});

test('sin importe no guarda: lo pide y luego basta con guardar', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); await page.goto('/nuevo/gasto'); await page.getByRole('button', { name: 'Ocio' }).click(); await expect(page).toHaveURL(/nuevo/); await expect(page.getByRole('button', { name: 'Ocio' })).toHaveAttribute('aria-pressed', 'true');
  await amount(page, '0,0'); await page.getByRole('button', { name: 'Guardar' }).click(); await expect(page).toHaveURL(/nuevo/);
  await page.getByRole('button', { name: 'Borrar cifra' }).click(); await amount(page, '7'); await page.getByRole('button', { name: 'Guardar' }).click(); await expect(page.locator('move-row').getByRole('link', { name: /Ocio.*−0,70/ })).toBeVisible();
});

test('modificar y borrar', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); await page.goto('/'); await spend(page, '12', 'Casa'); await page.locator('move-row').getByRole('link', { name: /Casa/ }).click(); await expect(page.getByRole('status', { name: 'Importe' })).toContainText('12'); await amount(page, '7,5'); await page.getByRole('button', { name: 'Transporte' }).click(); await page.getByLabel('Nota').fill('Metro'); await shot(page, info, '06-modificar');
  await page.getByRole('button', { name: 'Guardar cambios' }).click(); await expect(page.locator('move-row').getByRole('link', { name: /Transporte Metro.*−7,50/ })).toBeVisible(); await page.getByRole('button', { name: 'Deshacer' }).click(); await expect(page.locator('move-row').getByRole('link', { name: /Casa.*−12,00/ })).toBeVisible();
  await page.locator('move-row').getByRole('link', { name: /Casa/ }).click(); await page.getByRole('button', { name: 'Borrar', exact: true }).click(); await expect(page.getByText('Todavía no hay nada')).toBeVisible(); await page.getByRole('button', { name: 'Deshacer' }).click(); await expect(page.locator('move-row').getByRole('link', { name: /Casa/ })).toBeVisible();
  await page.goto('/movimiento/no-existe'); await expect(page.getByText('ya no existe')).toBeVisible(); await expect(page).toHaveURL('/');
});

test('dos dispositivos sin red acaban iguales', async ({ browser }, info) => {
  const a = await newUser(browser, info), b = await device(browser, info, a.username); await a.page.goto('/'); await spend(a.page, '10', 'Casa'); await expect(synced(a.page)).toBeVisible(); await b.page.goto('/'); await expect(b.page.locator('move-row').getByRole('link', { name: /Casa/ })).toBeVisible();
  await a.page.waitForLoadState('networkidle'); await b.page.waitForLoadState('networkidle'); await a.ctx.setOffline(true); await b.ctx.setOffline(true);
  await spend(a.page, '1', 'Ocio'); await expect(a.page.getByText(/Sin conexión · 1 pendiente/).filter({ visible: true }).first()).toBeVisible(); await shot(a.page, info, '06-sin-conexion');
  await b.page.locator('move-row').getByRole('link', { name: /Casa/ }).click(); await amount(b.page, '20'); await b.page.getByRole('button', { name: 'Guardar cambios' }).click(); await a.page.locator('move-row').getByRole('link', { name: /Casa/ }).click(); await a.page.getByLabel('Nota').fill('luz'); await a.page.getByRole('button', { name: 'Guardar cambios' }).click();
  await online(a); await expect(synced(a.page)).toBeVisible(); await online(b); await expect(synced(b.page)).toBeVisible(); await a.page.evaluate(() => dispatchEvent(new Event('focus')));
  for (const p of [a.page, b.page]) { await expect(p.locator('move-row').getByRole('link', { name: /Casa luz.*−20,00/ })).toBeVisible(); await expect(p.locator('move-row').getByRole('link', { name: /Ocio.*−1,00/ })).toBeVisible(); await expect(p.locator('move-row')).toHaveCount(2); } expect([...a.errors, ...b.errors]).toEqual([]);
});

test('dos pestañas: la otra se entera sin red, y al volver solo envía una', async ({ browser }, info) => {
  const { page, ctx, errors } = await newUser(browser, info); await page.goto('/'); await expect(synced(page)).toBeVisible(); const other = await ctx.newPage(); await other.goto('/'); await expect(synced(other)).toBeVisible(); await page.waitForLoadState('networkidle'); await other.waitForLoadState('networkidle');
  await ctx.setOffline(true); await spend(page, '5', 'Casa'); await expect(other.locator('move-row').getByRole('link', { name: /Casa.*−5,00/ })).toBeVisible(); await spend(other, '6', 'Ocio'); await expect(page.locator('move-row')).toHaveCount(2);
  const sent: string[] = []; for (const p of [page, other]) p.on('response', (r) => { if (r.url().endsWith('/api/sync')) sent.push(...r.request().postDataJSON().groups.map((g: any) => g.group)); });
  await ctx.setOffline(false); await Promise.all([page, other].map((p) => p.evaluate(() => dispatchEvent(new Event('focus'))))); await expect(synced(page)).toBeVisible(); await expect(synced(other)).toBeVisible(); expect(sent).toHaveLength(2); expect(new Set(sent).size).toBe(2); await expect(other.locator('move-row')).toHaveCount(2); expect(errors).toEqual([]);
});

test('lo guardado sobrevive a cerrar de golpe', async ({ browser }, info) => {
  const { page, ctx } = await newUser(browser, info); await page.goto('/'); await expect(synced(page)).toBeVisible(); await ctx.route('**/api/sync', (r) => r.abort()); await spend(page, '3', 'Salud'); await page.close({ runBeforeUnload: false });
  const p = await ctx.newPage(); await p.goto('/'); await expect(p.locator('move-row').getByRole('link', { name: /Salud/ })).toBeVisible(); await expect(p.getByText(/1 pendiente/).filter({ visible: true }).first()).toBeVisible();
  p.on('dialog', (d) => d.dismiss()); await p.goto('/cuenta'); await p.getByRole('button', { name: 'Cerrar sesión' }).click(); await expect(p).toHaveURL(/cuenta/); // avisa antes de perder lo pendiente
});

test('todo con el teclado', async ({ browser }, info) => {
  test.skip(info.project.name !== 'pc'); const { page } = await newUser(browser, info); await page.goto('/'); await expect(page.getByText('Todavía no hay nada')).toBeVisible(); await page.keyboard.press('g'); await expect(page.getByRole('group', { name: 'Teclado de importes' })).toBeVisible(); await expect(page.getByRole('group', { name: 'Teclado de importes' }).getByRole('button')).toHaveCount(12); await page.keyboard.type('+2-5*/.5'); await expect(page.getByRole('status', { name: 'Importe' })).toHaveText('25,5€'); await page.keyboard.press('Backspace');
  await page.getByRole('button', { name: 'Coche' }).focus(); await page.keyboard.press('Enter'); await expect(page.locator('move-row').getByRole('link', { name: /Coche.*−25,00/ })).toBeVisible(); await page.keyboard.press('Control+z'); await expect(page.getByText('Todavía no hay nada')).toBeVisible(); await page.keyboard.press('Control+Shift+Z'); await expect(page.locator('move-row').getByRole('link', { name: /Coche/ })).toBeVisible();
  await page.keyboard.press('i'); await expect(page).toHaveURL(/ingreso/); await page.keyboard.press('Escape'); await expect(page).toHaveURL('/');
});

test('primera carga lenta o sin red: lo dice, y al llegar los datos se puede apuntar sin volver atrás', async ({ browser }, info) => {
  const { page, ctx } = await newUser(browser, info); let mode: 'espera' | 'corta' | 'pasa' = 'espera'; const held: (() => void)[] = [];
  await ctx.route('**/api/sync', async (r) => { if (mode === 'espera') await new Promise<void>((ok) => held.push(ok)); if (mode === 'corta') await r.abort(); else await r.continue(); });
  await page.goto('/'); await expect(page.getByText('Preparando…').filter({ visible: true }).first()).toBeVisible(); await expect(synced(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'Apuntar gasto' }).click(); await amount(page, '4'); await expect(page.getByText('Preparando tus tags…')).toBeVisible();
  mode = 'corta'; held.splice(0).forEach((f) => f()); await expect(page.getByText(/La primera vez hace falta conexión/)).toBeVisible(); await shot(page, info, '06-primera-vez');
  mode = 'pasa'; await page.getByRole('button', { name: 'Reintentar' }).click(); await page.getByRole('button', { name: 'Ocio', exact: true }).click(); await expect(page.locator('move-row').getByRole('link', { name: /Ocio.*−4,00/ })).toBeVisible();
});

test('«Al día» solo aparece cuando ya está escrito: recargar en ese momento no pierde nada', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); await page.goto('/ajustes'); await expect(synced(page)).toBeVisible();
  // Se anota todo lo que enseña el indicador desde el instante del toque: entre medias tiene que avisar.
  const text = await page.evaluate(async () => {
    const seen: string[] = [], o = new MutationObserver(() => seen.push(...[...document.querySelectorAll('sync-badge')].map((x) => x.textContent!.trim()))); o.observe(document.body, { subtree: true, childList: true, characterData: true });
    ([...document.querySelectorAll('[role=radio]')].find((x) => x.textContent!.includes('Ciruela')) as HTMLElement).click(); await new Promise((r) => setTimeout(r, 400)); o.disconnect(); return seen;
  });
  expect(text.join()).toMatch(/Guardando|pendiente/); await settled(page); await page.reload(); await expect(synced(page)).toBeVisible(); expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('ciruela');
});
