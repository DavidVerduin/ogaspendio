import { expect } from '@playwright/test';
import { newUser, shot, synced, test, uniq } from './helpers';

test('crear cuenta, salir y volver a entrar', async ({ page }, info) => {
  const u = uniq('ana');
  await page.goto('/cuenta'); await expect(page).toHaveURL(/entrar\?volver=%2Fcuenta/); await shot(page, info, '01-entrar');
  await page.getByRole('button', { name: 'Crear una cuenta nueva' }).click();
  await page.getByLabel('Usuario').fill(u); await page.getByLabel('Tu nombre').fill('Ana'); await page.getByLabel(/Contraseña/).fill('corta');
  await page.getByRole('button', { name: 'Crear cuenta' }).click(); await expect(page.getByRole('alert')).toContainText('al menos 8');
  await page.getByLabel(/Contraseña/).fill('password-1'); await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible(); await shot(page, info, '02-cuenta');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click(); await expect(page).toHaveURL(/entrar/);
  await page.getByLabel('Usuario').fill(u); await page.getByLabel('Contraseña').fill('password-1'); await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL('/'); await page.getByRole('dialog').getByRole('button', { name: 'No ofrecer más tutoriales' }).click(); await expect(page.getByText('Todavía no hay nada')).toBeVisible();
});

test('cambiar la contraseña desde la cuenta', async ({ browser }, info) => {
  const { page, api, username, errors } = await newUser(browser, info);
  await page.goto('/cuenta'); await page.getByLabel('Contraseña actual').fill('password-1'); await page.getByLabel(/Contraseña nueva/).fill('password-2');
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click(); await expect(page.getByText('Contraseña cambiada')).toBeVisible();
  expect((await api.post('/api/auth/login', { data: { username, password: 'password-2' } })).ok()).toBe(true); expect(errors).toEqual([]);
});

test('administración: solo para el administrador', async ({ browser }, info) => {
  const { page, api, username } = await newUser(browser, info);
  await page.goto('/admin'); await expect(page).toHaveURL('/');
  await api.post('/api/auth/login', { data: { username: 'admin', password: 'admin-pass-1' } });
  await page.goto('/admin'); const row = page.locator('.u', { hasText: username });
  await row.getByRole('button', { name: 'Desactivar' }).click(); await expect(row.getByText('desactivado')).toBeVisible();
  expect((await api.post('/api/auth/login', { data: { username, password: 'password-1' } })).status()).toBe(403);
});

test('si la sesión caduca se sigue dentro y se puede volver a entrar', async ({ browser }, info) => {
  const { page, ctx } = await newUser(browser, info); await page.goto('/'); await expect(page.getByText('Todavía no hay nada')).toBeVisible(); await ctx.clearCookies(); await page.reload();
  await expect(page.getByText('Todavía no hay nada')).toBeVisible(); await page.getByRole('button', { name: /Entra para sincronizar/ }).filter({ visible: true }).first().click();
  await page.getByLabel('Contraseña').fill('password-1'); await page.getByRole('button', { name: 'Entrar' }).click(); await expect(synced(page)).toBeVisible();
});
