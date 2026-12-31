import { expect } from '@playwright/test';
import { today } from '../../shared/src/dates.js';
import { device, newUser, shot, test, uniq } from './helpers';

test('panel de uso: enseña lo que se ha medido y solo al administrador', async ({ browser }, info) => {
  // Cada navegador de pruebas usa un dispositivo y un modo que nadie más usa a la vez, porque el servidor es común.
  const u = await newUser(browser, info), day = today(), kind = 'tableta', ver = uniq('v').slice(0, 20).toLowerCase(), it = (ms: number, extra = {}) => ({ id: uniq('intento-'), day, mode: 'edit', type: 'expense', origin: 'lista', device: kind, online: true, version: ver, ms, result: 'saved', steps: [{ c: 'cifra', a: 'tap', t: 1, n: 2 }, { c: 'nota', a: 'fix', t: 2, n: 1 }, { c: 'guardar', a: 'tap', t: ms, n: 1 }], ...extra });
  expect((await u.api.post('/api/usage', { data: { items: [it(2000), it(3500), it(9000), it(100, { result: 'cancelled', steps: [] })] } })).ok()).toBe(true); await u.page.goto('/admin/uso'); await expect(u.page).toHaveURL('/');
  const a = await device(browser, info); await a.api.post('/api/auth/login', { data: { username: 'admin', password: 'admin-pass-1' } }); await a.page.goto('/admin'); await a.page.getByRole('link', { name: 'Cómo se usa la aplicación' }).click(); await a.page.locator('.filters').getByLabel('Dispositivo').selectOption('Tableta'); await a.page.locator('.filters').getByLabel('Qué').selectOption('Modificar');
  const row = a.page.getByRole('row', { name: new RegExp(ver) }); await expect(row.getByRole('cell')).toHaveText(['4', '3,5 s', '9 s', '5', '75 %']); await expect(a.page.getByText('Importe → Nota → Guardar')).toBeVisible(); await expect(a.page.getByText('Sin tocar nada')).toBeVisible(); await expect(a.page.getByText('en 4 pasos', { exact: true })).toBeVisible(); await a.page.evaluate(() => scrollTo(0, 0)); await shot(a.page, info, '17-uso'); await a.page.locator('.filters').getByLabel('Qué').selectOption('Apuntar'); await expect(a.page.getByText('No hay ningún intento medido')).toBeVisible(); expect(a.errors).toEqual([]);
});
