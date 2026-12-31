import AxeBuilder from '@axe-core/playwright';
import { APIRequestContext, Browser, BrowserContext, expect, Page, test as base, TestInfo } from '@playwright/test';
import { format } from '../../shared/src/dates.js';
import { stampOf } from '../../shared/src/hlc.js';
import { createOp, editOp, OP_VERSION } from '../../shared/src/ops.js';
import { PREFS_ID } from '../../shared/src/schema.js';
import { IDS } from '../src/app/tour/steps';

const opened: BrowserContext[] = [];
/** Cierra al terminar los navegadores que abre cada prueba. Si no, se acumulan sincronizando y cada prueba va más lenta que la anterior. */
export const test = base.extend<{ cleanup: void }>({ cleanup: [async ({}, use) => { await use(); await Promise.all(opened.splice(0).map((c) => c.close())); }, { auto: true }] });
let n = 0;
export const uniq = (p: string) => `${p}${Date.now().toString(36)}${process.pid.toString(36)}${n++}`;

/** Captura para revisar y para el PR. Comprueba además que nada se sale por los lados y que no hay fallos de accesibilidad. */
export async function shot(page: Page, info: TestInfo, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `desbordamiento horizontal en ${name}`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/shots/${name}-${info.project.name}.png` });
  await a11y(page, name);
}
export async function a11y(page: Page, name = '') {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((x) => `${x.target} ${x.any[0]?.message ?? ''}`).join(' | ')}`), `accesibilidad en ${name}`).toEqual([]);
}
/** Usuario nuevo con su propio navegador. `errors` recoge los fallos de consola. Con los tutoriales ya vistos, salvo que se pida. */
export async function newUser(browser: Browser, info: TestInfo, name = 'Oga', tutorial = false) {
  const username = uniq(name.toLowerCase()), d = await device(browser, info);
  const r = await d.ctx.request.post('/api/auth/register', { data: { username, displayName: name, password: 'password-1' } });
  expect(r.status()).toBe(201);
  if (!tutorial) {
    const device = `prueba${n++}${Date.now().toString(36)}`, group = uniq('grupo-'), op = editOp({ id: PREFS_ID, entity: 'prefs', created: true, fields: {}, stamps: {}, edits: {}, del: null }, { tours: IDS }, { id: uniq('op-'), group, stamp: stampOf(Date.now(), 0, device) });
    const s = await d.ctx.request.post('/api/sync', { data: { v: OP_VERSION, device, cursor: 0, groups: [{ group, ops: [op] }] } }); expect(s.ok()).toBe(true); expect((await s.json()).acks[0].error).toBeUndefined();
  }
  return { ...d, username };
}
/** Otro dispositivo. Con `username`, ya con la sesión abierta. `sw`: con service worker; apagado por defecto para que las pruebas no dependan de lo guardado. */
export async function device(browser: Browser, info: TestInfo, username?: string, sw = false) {
  const u = info.project.use;
  const ctx = await browser.newContext({ baseURL: u.baseURL, viewport: u.viewport, hasTouch: u.hasTouch, isMobile: u.isMobile, locale: u.locale, timezoneId: u.timezoneId, serviceWorkers: sw ? 'allow' : 'block' });
  opened.push(ctx);
  if (username) expect((await ctx.request.post('/api/auth/login', { data: { username, password: 'password-1' } })).ok()).toBe(true);
  const page = await ctx.newPage(), errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|WebKit encountered an internal error/.test(m.text())) errors.push(m.text()); });
  return { ctx, page, errors, api: ctx.request };
}
/** Vuelve la red. WebKit no siempre lanza «online»: se simula también que la aplicación vuelve al primer plano. */
export async function online(d: { ctx: BrowserContext; page: Page }) { await d.ctx.setOffline(false); await d.page.evaluate(() => dispatchEvent(new Event('focus'))); }
/** Indicador de sincronización con todo enviado. */
export const synced = (page: Page) => page.getByText('Al día', { exact: true }).filter({ visible: true }).first();
/** Espera a que lo último que se ha tocado esté escrito y enviado. Deja pasar un fotograma: el indicador se pinta en el siguiente. */
export async function settled(page: Page) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)))); await expect(synced(page)).toBeVisible(); }
/** Teclea un importe tocando el teclado de la pantalla. */
export async function amount(page: Page, keys: string) {
  for (const k of keys) await page.getByRole('group', { name: 'Teclado de importes' }).getByRole('button', { name: k === ',' ? 'Coma' : k, exact: true }).click();
}
/** Elige un día en el calendario: lo abre, va a su mes desde la vista de los años y lo toca. */
export async function pickDate(page: Page, label: string, date: string) {
  await page.getByRole('button', { name: `${label}: ` }).click(); const box = page.getByRole('dialog', { name: label }); await box.locator('.title').click(); await box.getByRole('button', { name: format(date, { month: 'long', year: 'numeric' }), exact: true }).click();
  await box.locator(`[data-day="${date}"]`).click(); await expect(box).toHaveCount(0);
}
/** Apunta un gasto (o ingreso) desde el inicio, con los mismos toques que una persona. */
export async function spend(page: Page, keys: string, tag: string, kind = 'gasto') {
  await page.getByRole('link', { name: `Apuntar ${kind}` }).click(); await amount(page, keys); await page.getByRole('button', { name: tag, exact: true }).click();
  await expect(page.getByText(/ guardado$/)).toBeVisible(); await expect(page).not.toHaveURL(/nuevo/);
}
/** Mete movimientos por la API de sincronización, como otro dispositivo. Mucho más rápido que apuntarlos uno a uno. */
export async function seed(api: APIRequestContext, list: { amount: number; date: string; tags?: string[]; type?: string; note?: string; account?: string }[]) {
  const device = `prueba${n++}${Date.now().toString(36)}`, group = uniq('grupo-'), at = Date.now();
  const ops = list.map((m, i) => createOp('movement', uniq('mov-'), { type: 'expense', account: 'cuenta-efectivo', tags: [m.type === 'income' ? 'cat-nomina' : 'cat-ocio'], at: at + i, note: '', ...m }, { id: uniq('op-'), group, stamp: stampOf(at, i, device) }));
  const r = await api.post('/api/sync', { data: { v: OP_VERSION, device, cursor: 0, groups: [{ group, ops }] } }); expect(r.ok()).toBe(true); expect((await r.json()).acks[0].error).toBeUndefined();
  return ops.map((o) => o.entityId);
}
/** La aplicación de Android sin Android: contesta a la interfaz lo que contestaría la parte nativa. `calls` guarda lo que se le pide y `fire` lanza un aviso suyo. */
export async function androidApp(browser: Browser, info: TestInfo, code = 3) {
  const d = await device(browser, info);
  await d.page.addInitScript((version) => {
    const w = window as any, listeners: Record<string, (x: unknown) => void> = {}, waiting: Record<string, unknown[]> = {}; w.calls = [];
    const methods: Record<string, Record<string, (o: any) => unknown>> = {
      CapacitorHttp: { request: async ({ url, method, headers, data }) => { const r = await fetch(url, { method, headers, body: data === undefined ? undefined : JSON.stringify(data), credentials: 'omit', redirect: 'manual' }), t = await r.text(); let body: unknown = t; try { body = JSON.parse(t); } catch { /* no es JSON */ } return { status: r.status, data: body, headers: {}, url }; } },
      Version: { get: () => ({ code: version }) }, Screen: { bars: () => undefined }, Files: { save: () => ({ saved: true }) },
    };
    w.fire = (name: string, x: unknown) => { if (listeners[name]) listeners[name](x); else (waiting[name] ??= []).push(x); };
    w.CapacitorCustomPlatform = { name: 'android' };
    w.Capacitor = {
      PluginHeaders: Object.entries(methods).map(([name, m]) => ({ name, methods: [...Object.keys(m).map((x) => ({ name: x, rtype: 'promise' })), { name: 'addListener' }, { name: 'removeListener' }] })),
      nativePromise: async (p: string, m: string, o: unknown) => { if (p !== 'CapacitorHttp') w.calls.push([`${p}.${m}`, o]); return methods[p][m](o); },
      nativeCallback: async (_p: string, m: string, o: { eventName: string }, cb: (x: unknown) => void) => { if (m === 'addListener') { listeners[o.eventName] = cb; for (const x of waiting[o.eventName]?.splice(0) ?? []) cb(x); } return '1'; },
    };
  }, code);
  /** Lo último que la interfaz pidió a esa función nativa. */
  const last = (name: string) => d.page.evaluate((n) => (window as any).calls.filter((c: unknown[]) => c[0] === n).at(-1)?.[1], name);
  /** Pulsa «atrás» como lo hace Android. */
  const back = async () => { const r = await d.page.evaluate(() => (window as any).ogaBack()); if (r === 'atras') await d.page.goBack(); return r as string; };
  const enter = async (username: string) => {
    await d.page.goto('/'); await d.page.getByLabel('Dirección de tu servidor').fill(new URL(info.project.use.baseURL!).host); await d.page.getByLabel('Usuario').fill(username); await d.page.getByLabel('Contraseña').fill('password-1'); await d.page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(synced(d.page)).toBeVisible();
  };
  return { ...d, last, back, enter };
}
