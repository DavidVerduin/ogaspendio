import { APIRequestContext, expect, Page } from '@playwright/test';
import { addDays, shortDay, today } from '../../shared/src/dates.js';
import { stampOf } from '../../shared/src/hlc.js';
import { createOp, OP_VERSION } from '../../shared/src/ops.js';
import { device, newUser, pickDate, online, settled, shot, spend, test, uniq } from './helpers';

const day = (n: number) => addDays(today(), n), name = (n: number) => shortDay(day(n), today());
/** Una regla que llega de otro dispositivo, sin haber apuntado nada todavía. */
async function seedRule(api: APIRequestContext, f: Record<string, unknown> & { id: string }) {
  const { id, ...x } = f, dev = 'pruebaregla', group = uniq('grupo-'), op = createOp('rule', id, { type: 'expense', amount: 1500, tags: ['cat-ocio'], account: 'cuenta-efectivo', unit: 'semana', every: 1, ...x }, { id: uniq('op-'), group, stamp: stampOf(Date.now(), 0, dev) });
  const r = await api.post('/api/sync', { data: { v: OP_VERSION, device: dev, cursor: 0, groups: [{ group, ops: [op] }] } }); expect((await r.json()).acks[0].error).toBeUndefined();
}
const row = (p: Page, t: string) => p.locator('.r', { hasText: t });
async function create(page: Page, f: { amount: string; tag: string; note: string; date?: string; every?: string; unit?: string }) {
  await page.getByRole('link', { name: 'Nuevo recurrente' }).click(); await page.getByLabel('Importe (€)').fill(f.amount); await page.getByRole('group', { name: 'Tags' }).getByRole('button', { name: f.tag, exact: true }).click(); await page.getByLabel('Nota').fill(f.note);
  if (f.every) await page.getByLabel('Se repite cada').fill(f.every); if (f.unit) await page.getByLabel('Unidad').selectOption(f.unit); if (f.date) await pickDate(page, 'Primera vez', f.date);
}
const save = (p: Page) => p.getByRole('button', { name: 'Guardar' }).click();

test('crear uno con fechas pasadas, cambiarlo, pausarlo y deshacer', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info); await page.goto('/ajustes'); await settled(page); await page.getByRole('link', { name: 'Gastos recurrentes' }).click(); await expect(page.getByText('se apunta solo el día que toca')).toBeVisible();
  await create(page, { amount: '0', tag: 'Casa', note: 'Alquiler', unit: 'semana', date: day(-10) }); await expect(page.getByText('se apuntarán 2 movimientos')).toBeVisible(); await save(page); await expect(page.getByText('El importe no es válido')).toBeVisible(); await page.getByLabel('Importe (€)').fill('650,50'); await shot(page, info, '13-recurrente'); await save(page);
  await expect(page.getByText('Guardado, con 2 movimientos')).toBeVisible(); await expect(row(page, 'Alquiler')).toContainText(`Cada semana · próximo: ${name(4)}`); await create(page, { amount: '12,99', tag: 'Ocio', note: 'Música', date: day(0), every: '2', unit: 'semana' }); await expect(page.getByText('se apuntará 1 movimiento.')).toBeVisible(); await save(page); await expect(row(page, 'Música')).toContainText(`Cada 2 semanas · próximo: ${name(14)}`); await shot(page, info, '13-recurrentes');
  await page.goto('/movimientos'); await page.getByLabel('Buscar').fill('alquiler'); await expect(page.locator('move-row')).toHaveCount(2); await expect(page.locator('move-row').first()).toContainText('Recurrente');
  await page.goto('/recurrentes'); await page.getByRole('link', { name: /Alquiler/ }).click(); await page.getByLabel('Importe (€)').fill('700'); await page.getByRole('button', { name: 'Próxima vez: ' }).click(); await expect(page.locator(`[data-day="${day(-1)}"]`)).toBeDisabled(); await page.getByRole('button', { name: 'Cerrar calendario' }).click(); await pickDate(page, 'Próxima vez', day(2)); await save(page); await expect(row(page, 'Alquiler')).toContainText(name(2)); await expect(row(page, 'Alquiler')).toContainText('−700,00');
  await page.getByRole('button', { name: 'Pausar Alquiler' }).click(); await expect(row(page, 'Alquiler')).toContainText('En pausa'); await page.getByRole('button', { name: 'Deshacer' }).click(); await expect(row(page, 'Alquiler')).toContainText(name(2)); await settled(page);
  await page.goto('/historico'); await expect(page.getByText('Recurrente «Casa» creado, con 2 movimientos')).toBeVisible(); expect(errors).toEqual([]);
});

test('lo que ya toca se apunta solo al abrir; lo de la pausa no', async ({ browser }, info) => {
  const { page, api } = await newUser(browser, info); await seedRule(api, { id: 'regla-gim', note: 'Gimnasio', start: day(-10) }); await seedRule(api, { id: 'regla-lu', note: 'Luz', start: day(-10), paused: true }); const found = async (q: string, n: number) => { await page.goto('/movimientos'); await page.getByLabel('Buscar').fill(q); await expect(page.locator('move-row')).toHaveCount(n); };
  await page.goto('/recurrentes'); await expect(row(page, 'Luz')).toContainText('En pausa'); await settled(page); await found('gimnasio', 2); await found('luz', 0); await page.goto('/recurrentes'); await page.getByRole('button', { name: 'Reanudar Luz' }).click(); await expect(row(page, 'Luz')).toContainText(name(4)); await settled(page); await found('luz', 0);
  await found('gimnasio', 2); await page.locator('move-row').first().getByRole('link').click(); await page.getByRole('button', { name: 'Borrar', exact: true }).first().click(); await expect(page.getByText('Borrado')).toBeVisible(); await settled(page); await page.reload(); await settled(page); await found('gimnasio', 1);
});

test('dos dispositivos sin red apuntan lo mismo y al volver hay uno', async ({ browser }, info) => {
  const a = await newUser(browser, info), b = await device(browser, info, a.username);
  // Empiezan ayer y llegan a hoy: el servidor no admite un reloj adelantado.
  for (const d of [a, b]) await d.page.clock.setFixedTime(new Date(Date.now() - 864e5));
  await a.page.goto('/recurrentes'); await settled(a.page); await create(a.page, { amount: '30', tag: 'Facturas', note: 'Internet' }); await pickDate(a.page, 'Primera vez', day(0)); await save(a.page); await expect(row(a.page, 'Internet')).toContainText('mañana'); await settled(a.page);
  await b.page.goto('/'); await settled(b.page);
  for (const d of [a, b]) { await d.page.getByRole('link', { name: 'Movimientos', exact: true }).click(); await d.page.getByRole('radio', { name: 'Año' }).click(); await d.ctx.setOffline(true); await d.page.clock.setFixedTime(new Date()); await d.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('focus')); }); await expect(d.page.locator('move-row', { hasText: 'Internet' })).toHaveCount(1, { timeout: 15_000 }); }
  for (const d of [a, b]) { await online(d); await settled(d.page); } await online(a); await settled(a.page); for (const d of [a, b]) await expect(d.page.locator('move-row', { hasText: 'Internet' })).toHaveCount(1);
  await b.page.getByRole('link', { name: 'Inicio', exact: true }).click(); await spend(b.page, '5', 'Ocio');
});

test('un tag usado por un recurrente se archiva, no se borra', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); await page.goto('/recurrentes'); await settled(page); await create(page, { amount: '30', tag: 'Mascotas', note: 'Pienso', every: '1' }); await pickDate(page, 'Primera vez', day(5)); await save(page); await expect(row(page, 'Pienso')).toBeVisible(); await page.goto('/tags/cat-mascotas'); await expect(page.getByRole('button', { name: 'Archivar' })).toBeVisible(); await expect(page.getByText('Lo usa un gasto recurrente')).toBeVisible();
  await page.goto('/recurrentes'); await page.getByRole('link', { name: /Pienso/ }).click(); await page.getByRole('radio', { name: 'Ingreso' }).click(); await save(page); await expect(page.getByText('Elige un tag')).toBeVisible(); await page.getByRole('button', { name: 'Nómina' }).click(); await save(page); await expect(row(page, 'Pienso')).toContainText('30,00'); await page.getByRole('link', { name: /Pienso/ }).click(); await page.getByRole('button', { name: 'Borrar' }).click(); await expect(row(page, 'Pienso')).toHaveCount(0);
});
