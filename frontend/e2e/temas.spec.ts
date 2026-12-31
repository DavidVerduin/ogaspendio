import { expect, Page } from '@playwright/test';
import { AUTO, THEMES } from '../src/app/core/themes';
import { a11y, device, newUser, settled, shot, synced, test } from './helpers';

const theme = (p: Page) => p.evaluate(() => document.documentElement.dataset['theme']);

test('todas las paletas cumplen contraste AA', () => {
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const mix = (a: string, b: string, part: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * part + parseInt(b.slice(i, i + 2), 16) * (1 - part)).toString(16).padStart(2, '0')).join('');
  expect(THEMES.length).toBeGreaterThanOrEqual(6); for (const id of Object.values(AUTO)) expect(THEMES.some((t) => t.id === id)).toBe(true);
  for (const t of THEMES) {
    for (const v of Object.values(t.vars)) expect(v).toMatch(/^#[0-9a-f]{6}$/);
    for (const c of ['text', 'muted', 'accent', 'out', 'in', 'warn']) for (const bg of ['bg', 'surface', 'raised']) expect(ratio(t.vars[c], t.vars[bg]), `${t.id}: ${c} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
    // Al apuntar, el fondo se tiñe con el color del gasto o del ingreso (11 % en la banda más intensa).
    for (const tone of ['out', 'in']) { const tint = mix(t.vars[tone], t.vars['bg'], .11); for (const c of ['text', 'muted', tone]) expect(ratio(t.vars[c], tint), `${t.id}: ${c} sobre el fondo de ${tone}`).toBeGreaterThanOrEqual(4.5); }
    expect(ratio(t.vars['accent-ink'], t.vars['accent']), `${t.id}: tinta sobre acento`).toBeGreaterThanOrEqual(4.5); expect(ratio(t.vars['surface'], t.vars['out']), `${t.id}: tarjeta sobre gasto`).toBeGreaterThanOrEqual(4.5);
  }
});

test('elegir un tema: se aplica, se recuerda y llega a otro dispositivo', async ({ browser }, info) => {
  const a = await newUser(browser, info); await a.page.goto('/ajustes'); await expect(a.page.getByRole('radio', { name: 'Automático' })).toBeChecked();
  await a.page.getByRole('radio', { name: 'Ciruela' }).click(); expect(await theme(a.page)).toBe('ciruela'); await settled(a.page);
  await a.page.reload(); expect(await theme(a.page)).toBe('ciruela'); await shot(a.page, info, '05-ajustes');
  const b = await device(browser, info, a.username); await b.page.goto('/'); await expect.poll(() => theme(b.page)).toBe('ciruela'); expect([...a.errors, ...b.errors]).toEqual([]);
});

test('automático sigue al modo del sistema', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); await page.emulateMedia({ colorScheme: 'dark' }); await page.goto('/'); expect(await theme(page)).toBe('noche'); await page.emulateMedia({ colorScheme: 'light' }); await expect.poll(() => theme(page)).toBe('menta');
});

// Una prueba por tema: juntas agotaban el tiempo cuando la máquina va cargada.
for (const t of THEMES) test(`aspecto del tema ${t.name}`, async ({ browser }, info) => {
  const { page } = await newUser(browser, info); await page.goto('/ajustes'); await expect(synced(page)).toBeVisible();
  await page.getByRole('radio', { name: t.name }).click(); await expect(synced(page)).toBeVisible(); await a11y(page, t.id); await expect(page.locator('section').first()).toHaveScreenshot(`tema-${t.id}.png`);
});

test('el fondo sale del rosco en el inicio y de la esquina en el resto, sin ensanchar la página', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info); const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const corner = () => page.evaluate(() => getComputedStyle(document.body, '::before').display !== 'none');
  await page.goto('/'); await expect(synced(page)).toBeVisible(); await expect(page.locator('.eco')).toBeVisible(); expect(await corner()).toBe(false); expect(await wide()).toBe(0);
  await page.goto('/nuevo/gasto'); await expect(page.locator('.eco')).toBeVisible(); expect(await corner()).toBe(false); expect(await wide()).toBe(0);
  for (const r of ['/movimientos', '/estadisticas', '/ajustes']) { await page.goto(r); await expect(page.locator('h1').first()).toBeVisible(); expect(await corner()).toBe(true); expect(await wide()).toBe(0); }
  expect(errors).toEqual([]);
});
