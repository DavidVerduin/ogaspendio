import { expect, Page } from '@playwright/test';
import { addDays, today } from '../../shared/src/dates.js';
import { newUser, seed, shot, spend, synced, test } from './helpers';

const NOW = new Date('2026-12-16T12:00:00+01:00');
const cents = (s: string | null) => Number(s!.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '')); const dd = (p: Page, name: string) => p.locator('dl div', { hasText: name }).locator('dd');
const LIST = [
  { amount: 125_000, date: '2026-12-01', type: 'income' }, { amount: 54_037, date: '2026-12-02', tags: ['cat-casa'], note: 'Alquiler' }, { amount: 8_249, date: '2026-12-15', tags: ['cat-supermercado'] }, { amount: 3_333, date: '2026-12-16', tags: ['cat-restaurantes'], note: 'Comida' }, { amount: 1_999, date: '2026-12-16' },
  { amount: 4_500, date: '2026-12-14', tags: ['cat-transporte'] }, { amount: 2_750, date: '2026-12-09', tags: ['cat-ropa'] }, { amount: 1_210, date: '2026-12-08', tags: ['cat-salud'] }, { amount: 990, date: '2026-12-05', tags: ['cat-regalos'] }, { amount: 7_000, date: '2026-11-20', tags: ['cat-coche'] }, { amount: 100_000, date: '2025-12-20', type: 'income' }, { amount: 600, date: '2026-12-25' },
];

test('totales por periodo, que cuadran al céntimo con la lista', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info); await page.clock.setFixedTime(NOW); await seed(api, LIST); await page.goto('/'); await expect(page.getByRole('heading', { name: 'Diciembre', exact: true })).toBeVisible();
  await expect(dd(page, 'Ingresos')).toHaveText('+1.250,00 €'); await expect(dd(page, 'Gastos')).toHaveText('−776,68 €'); await expect(dd(page, 'Saldo')).toHaveText('473,32 €');
  const rows = await page.locator('move-row b.num').allTextContents(); expect(rows).toHaveLength(10); expect(rows.reduce((a, x) => a + cents(x), 0)).toBe(47_332); expect((await page.locator('.cats li a > b').allTextContents()).reduce((a, x) => a + cents(x), 0)).toBe(77_668); expect((await page.locator('.cats li small').allTextContents()).reduce((a, x) => a + parseInt(x), 0)).toBe(100);
  await page.evaluate(() => scrollTo(0, 0)); await shot(page, info, '07-inicio');
  const check = async (kind: string, name: string, out: string) => { await page.getByRole('radio', { name: kind }).click(); await expect(page.locator('period-bar h2')).toHaveText(name); await expect(dd(page, 'Gastos')).toHaveText(out); };
  await check('Día', 'Hoy', '−53,32 €'); await check('Semana', '14 – 20 dic', '−180,81 €'); await check('Año', '2026', '−846,68 €'); await page.reload(); await expect(page.locator('period-bar h2')).toHaveText('2026'); await page.getByRole('button', { name: 'Periodo anterior' }).click(); await expect(dd(page, 'Ingresos')).toHaveText('+1.000,00 €'); await page.getByRole('button', { name: 'Volver a hoy' }).click(); await expect(page.locator('period-bar h2')).toHaveText('2026');
  await check('Mes', 'Diciembre', '−776,68 €'); await page.getByRole('button', { name: 'Periodo siguiente' }).click(); await expect(page.locator('period-bar h2')).toHaveText('Enero de 2027'); await expect(page.getByText('Nada apuntado en este periodo')).toBeVisible(); await shot(page, info, '07-vacio'); expect(errors).toEqual([]);
});

test('una porción enseña su tag; otra vez, o fuera, vuelve al general', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info); await page.clock.setFixedTime(NOW); await seed(api, LIST); await page.goto('/'); const donut = page.locator('ui-donut'), arc = page.locator('.arc'), touch = Boolean(info.project.use.hasTouch); await expect(arc).toHaveCount(7);
  /** Un punto del trazo de esa porción, donde caería el dedo. */
  const spot = (i: number) => arc.nth(i).evaluate((c: SVGCircleElement) => { const [d] = c.getAttribute('stroke-dasharray')!.split(' ').map(Number), p = c.getPointAtLength(d / 2 - Number(c.getAttribute('stroke-dashoffset'))).matrixTransform(c.getScreenCTM()!); return { x: p.x, y: p.y }; });
  const tap = async (p: { x: number; y: number }) => { if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); };
  const general = () => expect(dd(page, 'Saldo')).toHaveText('473,32 €');
  await page.evaluate(() => scrollTo(0, 0)); await general(); await tap(await spot(0)); await expect(donut).toContainText('Casa'); await expect(donut).toContainText('540,37 €'); await shot(page, info, '26-detalle'); await tap(await spot(0)); await general();
  await tap(await spot(0)); await tap(await spot(6)); await expect(donut).toContainText('Otros 2'); const b = (await donut.boundingBox())!; await tap({ x: b.x + b.width / 2, y: b.y + b.height / 2 }); if (!touch) await page.mouse.move(2, 2); await general();
  if (!touch) { const p = await spot(1); await page.mouse.move(p.x, p.y); await expect(donut).toContainText('Supermercado'); await page.mouse.move(2, 2); await general(); await page.locator('.cats a').first().focus(); await expect(donut).toContainText('Casa'); await page.locator('.cats a').first().blur(); await general(); }
  expect(errors).toEqual([]);
});

test('los dos botones miden lo mismo, y el centro cabe en el dónut hasta con cifras enormes y en un móvil pequeño', async ({ browser }, info) => {
  const { page, api } = await newUser(browser, info); await page.clock.setFixedTime(NOW); await seed(api, [{ amount: 1_234_567_890, date: '2026-12-01', type: 'income' }, { amount: 9_999_999_999, date: '2026-12-02', tags: ['cat-casa'] }]); await page.goto('/'); await expect(dd(page, 'Gastos')).toHaveText('−99.999.999,99 €');
  /** Cuánto se sale del hueco del dónut la esquina más lejana de lo escrito, en píxeles. */
  const out = () => page.locator('ui-donut').evaluate((d) => { const s = d.querySelector('svg')!.getBoundingClientRect(), t = d.querySelector('.track')!, r = ((Number(t.getAttribute('r')) - parseFloat(getComputedStyle(t).strokeWidth) / 2) / 100) * s.width, x = s.x + s.width / 2, y = s.y + s.height / 2; return Math.max(...[...d.querySelectorAll('.mid dd, .mid b, .mid small')].flatMap((e) => { const g = document.createRange(); g.selectNodeContents(e); const q = g.getBoundingClientRect(); return q.width ? [q.left, q.right].flatMap((a) => [q.top, q.bottom].map((b) => Math.hypot(a - x, b - y) - r)) : []; })); });
  const widths = () => page.locator('ui-actions a').evaluateAll((l) => l.map((a) => Math.round(a.getBoundingClientRect().width)));
  for (const size of [info.project.use.viewport!, { width: 320, height: 568 }]) { await page.setViewportSize(size); expect(await out(), `${size.width}`).toBeLessThanOrEqual(0); const [a, b] = await widths(); expect(a).toBe(b); }
  await shot(page, info, '26-enorme'); expect(await page.locator('.track').evaluate((t) => parseFloat(getComputedStyle(t).strokeWidth))).toBeGreaterThan(12);
});

test('deslizar cambia de mes; en vertical, no', async ({ browser }, info) => {
  test.skip(info.project.name !== 'movil'); const { page, api } = await newUser(browser, info); await page.clock.setFixedTime(NOW); await seed(api, LIST); await page.goto('/'); await expect(synced(page)).toBeVisible();
  const swipe = async (x1: number, y1: number, x2: number, y2: number) => { const c = await page.context().newCDPSession(page); await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] }); for (let i = 1; i <= 5; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + ((x2 - x1) * i) / 5, y: y1 + ((y2 - y1) * i) / 5 }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  await swipe(80, 300, 300, 310); await expect(page.locator('period-bar h2')).toHaveText('Noviembre'); await swipe(200, 500, 220, 300); await expect(page.locator('period-bar h2')).toHaveText('Noviembre'); await swipe(300, 300, 80, 290); await expect(page.locator('period-bar h2')).toHaveText('Diciembre');
});

test('muchos movimientos: la lista crece a petición y el total no cambia', async ({ browser }, info) => {
  const { page, api } = await newUser(browser, info); const d = today(NOW); await page.clock.setFixedTime(NOW); await seed(api, Array.from({ length: 150 }, (_, i) => ({ amount: 101, date: i < 100 ? d : addDays(d, -1) }))); await page.goto('/'); await page.getByRole('radio', { name: 'Año' }).click(); const n = page.locator('move-row'); await expect(n).toHaveCount(60); await expect(page.locator('move-list h3').first()).toContainText('−101,00');
  await page.getByRole('button', { name: 'Ver más' }).click(); await expect(n).toHaveCount(120); await spend(page, '1', 'Ocio'); await expect(page.locator('period-bar h2')).toHaveText(d.slice(0, 4));
});
