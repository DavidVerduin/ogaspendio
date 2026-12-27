import fs from 'node:fs';
import { expect, Page, test } from '@playwright/test';
import { device, newUser, shot, spend, synced } from './helpers';

const controlled = (p: Page) => p.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise<void>((ok) => { if (navigator.serviceWorker.controller) ok(); else navigator.serviceWorker.addEventListener('controllerchange', () => ok()); })));
async function ready(browser: any, info: any) { const u = await newUser(browser, info), d = await device(browser, info, u.username, true); await d.page.goto('/'); await controlled(d.page); await expect(synced(d.page)).toBeVisible(); return { ...d, username: u.username }; }

test('se abre y se usa sin red, y al volver se sincroniza', async ({ browser }, info) => {
  test.skip(info.project.name === 'webkit', 'Playwright no simula la falta de red dentro del service worker de WebKit'); const { page, ctx, username } = await ready(browser, info); await ctx.setOffline(true); await page.close(); const p = await ctx.newPage();
  for (const [url, text] of [['/ajustes', 'Colores'], ['/categorias', 'Supermercado'], ['/', 'Todavía no hay nada']]) { await p.goto(url); await expect(p.getByText(text).first()).toBeVisible(); } await spend(p, '4,5', 'Ocio'); await p.reload(); await expect(p.locator('move-row')).toHaveCount(1); await expect(p.getByText('Sin conexión · 1 pendiente').filter({ visible: true }).first()).toBeVisible();
  await ctx.setOffline(false); await expect(synced(p)).toBeVisible(); const b = await device(browser, info, username); await b.page.goto('/'); await expect(b.page.locator('move-row')).toHaveCount(1);
});

test('con el servidor caído se sigue dentro', async ({ browser }, info) => {
  const { page, ctx } = await newUser(browser, info); await page.goto('/'); await expect(synced(page)).toBeVisible(); await ctx.route('**/api/**', (r) => r.fulfill({ status: 502, body: 'mal' })); await page.reload(); await expect(page.getByText('Todavía no hay nada')).toBeVisible(); await spend(page, '4', 'Ocio'); await expect(page.locator('move-row')).toHaveCount(1);
});

// Las dos cambian el mismo sw.js: van seguidas, nunca a la vez.
test.describe('versión nueva', () => {
test.describe.configure({ mode: 'default' });
test('avisa de una versión nueva y solo cambia cuando se acepta', async ({ browser }, info) => {
  test.skip(info.project.name !== 'pc'); const { page } = await ready(browser, info), file = 'dist/frontend/browser/sw.js', old = fs.readFileSync(file, 'utf8');
  try {
    await page.goto('/nuevo/gasto'); await expect(page.getByRole('group', { name: 'Teclado de importes' })).toBeVisible(); await page.keyboard.type('12'); fs.writeFileSync(file, old.replace(/VERSION = '(\w+)'/, "VERSION = 'nueva'")); await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; await r.update(); }); await page.waitForTimeout(800); await expect(page.getByRole('status', { name: 'Importe' })).toContainText('12'); // a mitad de un apunte no molesta
    await page.keyboard.press('Escape'); await expect(page.getByText('Hay una versión nueva')).toBeVisible(); await shot(page, info, '09-version'); await page.getByRole('button', { name: 'Actualizar' }).click(); await expect(page.getByText('Hay una versión nueva')).toHaveCount(0); await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['ogaspendio-nueva']); await expect(synced(page)).toBeVisible();
  } finally { fs.writeFileSync(file, old); }
});

test('aceptar la versión nueva en una pestaña no corta lo que se apunta en otra', async ({ browser }, info) => {
  test.skip(info.project.name !== 'pc'); const { page, ctx } = await ready(browser, info), other = await ctx.newPage(), file = 'dist/frontend/browser/sw.js', old = fs.readFileSync(file, 'utf8'); let loads = 0, mine = 0;
  try {
    await other.goto('/'); await expect(synced(other)).toBeVisible(); await other.getByRole('link', { name: 'Apuntar gasto' }).click(); await expect(other.getByRole('group', { name: 'Teclado de importes' })).toBeVisible(); await other.keyboard.type('12'); other.on('load', () => loads++);
    fs.writeFileSync(file, old.replace(/VERSION = '(\w+)'/, "VERSION = 'otra'")); await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; await r.update(); }); page.on('load', () => mine++); await page.getByRole('button', { name: 'Actualizar' }).click(); await expect.poll(() => mine).toBe(1); await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['ogaspendio-otra']); // aunque sea la misma apertura en que se instaló
    await expect(synced(page)).toBeVisible();
    await other.waitForTimeout(800); expect(loads).toBe(0); await expect(other.getByRole('status', { name: 'Importe' })).toContainText('12');
    await other.getByRole('button', { name: 'Ocio', exact: true }).click(); await expect.poll(() => loads).toBe(1); await expect(other.locator('move-row').getByRole('link', { name: /Ocio.*−12,00/ })).toBeVisible(); await expect(page.locator('move-row')).toHaveCount(1); // al terminar sí cambia, y no se pierde nada
  } finally { fs.writeFileSync(file, old); }
});
});

test('cumple lo necesario para instalarse', async ({ browser }, info) => {
  const { page, api } = await newUser(browser, info), m = await (await api.get('/manifest.webmanifest')).json(); expect(m.display).toBe('standalone'); for (const i of m.icons) { const r = await api.get('/' + i.src); expect(r.headers()['content-type']).toBe('image/png'); expect((await r.body()).readUInt32BE(16)).toBe(parseInt(i.sizes)); }
  for (const s of m.shortcuts) { await page.goto(s.url); await expect(page.getByRole('heading', { name: s.name })).toBeAttached(); } const sw = await api.get('/sw.js'); expect(sw.headers()['cache-control']).toBe('no-cache'); expect(await sw.text()).not.toMatch(/__\w+__'/);
  if (info.project.name === 'webkit') return; const c = await page.context().newCDPSession(page); await page.goto('/ajustes'); await expect(page.getByRole('heading', { name: 'Instalar' })).toBeVisible(); expect((await c.send('Page.getAppManifest')).errors).toEqual([]);
});
