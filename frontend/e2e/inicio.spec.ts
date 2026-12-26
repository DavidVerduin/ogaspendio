import { expect, Page, test } from '@playwright/test';
import { addDays, today } from '../../shared/src/dates.js';
import { newUser, seed, shot, spend, synced } from './helpers';

const NOW = new Date('2026-12-16T12:00:00+01:00');
const cents = (s: string | null) => Number(s!.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '')); const dd = (p: Page, name: string) => p.locator('dl div', { hasText: name }).locator('dd');
const LIST = [
  { amount: 125_000, date: '2026-12-01', type: 'income' }, { amount: 54_037, date: '2026-12-02', category: 'cat-casa', note: 'Alquiler' }, { amount: 8_249, date: '2026-12-15', category: 'cat-supermercado' }, { amount: 3_333, date: '2026-12-16', category: 'cat-restaurantes', note: 'Comida' }, { amount: 1_999, date: '2026-12-16' },
  { amount: 4_500, date: '2026-12-14', category: 'cat-transporte' }, { amount: 2_750, date: '2026-12-09', category: 'cat-ropa' }, { amount: 1_210, date: '2026-12-08', category: 'cat-salud' }, { amount: 990, date: '2026-12-05', category: 'cat-regalos' }, { amount: 7_000, date: '2026-11-20', category: 'cat-coche' }, { amount: 100_000, date: '2025-12-20', type: 'income' }, { amount: 600, date: '2026-12-25' },
];

test('totales por periodo, que cuadran al céntimo con la lista', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info); await page.clock.setFixedTime(NOW); await seed(api, LIST); await page.goto('/'); await expect(page.getByRole('heading', { name: 'Diciembre', exact: true })).toBeVisible();
  await expect(dd(page, 'Ingresos')).toHaveText('1.250,00 €'); await expect(dd(page, 'Gastos')).toHaveText('776,68 €'); await expect(page.locator('ui-donut b')).toHaveText('+473,32 €'); await expect(dd(page, 'Saldo hoy')).toHaveText('1.409,32 €'); // sin contar lo del día 25
  const rows = await page.locator('move-row b.num').allTextContents(); expect(rows).toHaveLength(10); expect(rows.reduce((a, x) => a + cents(x), 0)).toBe(47_332); expect((await page.locator('.cats li a > b').allTextContents()).reduce((a, x) => a + cents(x), 0)).toBe(77_668); expect((await page.locator('.cats li small').allTextContents()).reduce((a, x) => a + parseInt(x), 0)).toBe(100);
  await page.evaluate(() => scrollTo(0, 0)); await shot(page, info, '07-inicio');
  const check = async (kind: string, name: string, out: string) => { await page.getByRole('radio', { name: kind }).click(); await expect(page.locator('period-bar h2')).toHaveText(name); await expect(dd(page, 'Gastos')).toHaveText(out); };
  await check('Día', 'Hoy', '53,32 €'); await check('Semana', '14 – 20 dic', '180,81 €'); await check('Año', '2026', '846,68 €'); await page.reload(); await expect(page.locator('period-bar h2')).toHaveText('2026'); await page.getByRole('button', { name: 'Periodo anterior' }).click(); await expect(dd(page, 'Ingresos')).toHaveText('1.000,00 €'); await page.getByRole('button', { name: 'Volver a hoy' }).click(); await expect(page.locator('period-bar h2')).toHaveText('2026');
  await check('Mes', 'Diciembre', '776,68 €'); await page.getByRole('button', { name: 'Periodo siguiente' }).click(); await expect(page.locator('period-bar h2')).toHaveText('Enero de 2027'); await expect(page.getByText('Nada apuntado en este periodo')).toBeVisible(); await shot(page, info, '07-vacio'); expect(errors).toEqual([]);
});

test('señalar una porción enseña su categoría, y lo pequeño se junta', async ({ browser }, info) => {
  const { page, api } = await newUser(browser, info); await page.clock.setFixedTime(NOW); await seed(api, LIST); await page.goto('/'); await expect(page.locator('.arc')).toHaveCount(7); await page.locator('.arc').first().dispatchEvent('click'); await expect(page.locator('ui-donut')).toContainText('Casa'); await expect(page.locator('ui-donut')).toContainText('540,37 €');
  await page.locator('.arc').last().dispatchEvent('click'); await expect(page.locator('ui-donut')).toContainText('Otras 2');
});

test('deslizar cambia de mes; en vertical, no', async ({ browser }, info) => {
  test.skip(info.project.name !== 'movil'); const { page, api } = await newUser(browser, info); await page.clock.setFixedTime(NOW); await seed(api, LIST); await page.goto('/'); await expect(synced(page)).toBeVisible();
  const swipe = async (x1: number, y1: number, x2: number, y2: number) => { const c = await page.context().newCDPSession(page); await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] }); for (let i = 1; i <= 5; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + ((x2 - x1) * i) / 5, y: y1 + ((y2 - y1) * i) / 5 }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  await swipe(80, 300, 300, 310); await expect(page.locator('period-bar h2')).toHaveText('Noviembre'); await swipe(200, 500, 220, 300); await expect(page.locator('period-bar h2')).toHaveText('Noviembre'); await swipe(300, 300, 80, 290); await expect(page.locator('period-bar h2')).toHaveText('Diciembre');
});

test('muchos movimientos: la lista crece a petición y el total no cambia', async ({ browser }, info) => {
  const { page, api } = await newUser(browser, info); const d = today(); await seed(api, Array.from({ length: 150 }, (_, i) => ({ amount: 101, date: i < 100 ? d : addDays(d, -1) }))); await page.goto('/'); await page.getByRole('radio', { name: 'Año' }).click(); const n = page.locator('move-row'); await expect(n).toHaveCount(60); await expect(page.locator('move-list h3').first()).toContainText('−101,00');
  await page.getByRole('button', { name: 'Ver más' }).click(); await expect(n).toHaveCount(120); await spend(page, '1', 'Ocio'); await expect(page.locator('period-bar h2')).toHaveText(d.slice(0, 4));
});
