import { expect, test } from '@playwright/test';
import { newUser, seed, shot } from './helpers';

const NOW = new Date('2026-12-16T12:00:00+01:00');
const LIST = [
  { amount: 50_000, date: '2026-12-02', category: 'cat-casa' }, { amount: 8_000, date: '2026-12-10', category: 'cat-ocio' }, { amount: 50_000, date: '2026-11-02', category: 'cat-casa' }, { amount: 2_000, date: '2026-11-10', category: 'cat-ocio' }, { amount: 90_000, date: '2026-11-28', category: 'cat-ocio' },
  { amount: 3_000, date: '2026-10-05', category: 'cat-salud' }, { amount: 40_000, date: '2025-12-05', category: 'cat-casa' }, { amount: 7_000, date: '2025-12-30', category: 'cat-casa' }, { amount: 120_000, date: '2026-12-01', type: 'income' }, { amount: 1_500, date: '2026-12-15', category: 'cat-salud' },
];

test('evolución de doce meses y comparación hasta el mismo día', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info); await page.clock.setFixedTime(NOW); await seed(api, LIST); await page.goto('/'); await page.getByRole('link', { name: 'Estadísticas' }).click(); const evo = page.getByRole('region', { name: 'Evolución' }), cmp = page.getByRole('region', { name: 'Comparación' });
  await expect(evo.locator('month-bars button')).toHaveCount(12); await expect(evo.locator('.head')).toContainText('595,00 €'); await expect(evo.locator('.head')).toContainText('725,00 €'); await expect(cmp).toContainText('+75,00 € más que en noviembre: 595,00 € frente a 520,00 €. Se comparan los dos meses hasta el día 16.'); await expect(cmp.locator('li').first()).toContainText('Ocio'); await expect(cmp.locator('li').first()).toContainText('+300 %'); await expect(cmp.locator('li', { hasText: 'Salud' })).toContainText('nuevo'); await shot(page, info, '15-estadisticas');
  await cmp.getByRole('radio', { name: 'Hace un año' }).click(); await expect(cmp).toContainText('diciembre de 2025: 595,00 € frente a 400,00 €'); await evo.getByRole('button', { name: /^noviembre de 2026: 1.420,00/ }).click(); await expect(evo.locator('.head')).toContainText('1.420,00 €'); await cmp.getByRole('radio', { name: 'Mes anterior' }).click(); await expect(cmp).toContainText('octubre: 1.420,00 € frente a 30,00 €.'); await expect(cmp).not.toContainText('hasta el día');
  await page.getByLabel('Qué quieres ver').selectOption('Casa'); await expect(evo.locator('.head')).toContainText('500,00 €'); await expect(cmp.locator('li')).toHaveCount(0); await evo.getByText('Ver como tabla').click(); await expect(evo.getByRole('row')).toHaveCount(13); await expect(evo.getByRole('row', { name: /Noviembre 500,00/ })).toBeVisible(); await page.getByLabel('Qué quieres ver').selectOption('Todos los ingresos'); await expect(evo.getByRole('row', { name: /Diciembre 1.200,00/ })).toBeVisible(); expect(errors).toEqual([]);
});

test('sin datos no hay media ni fallos, y desde la comparación se llega a los movimientos', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info); await page.goto('/estadisticas'); await expect(page.getByText('Nada apuntado en ninguno de los dos')).toBeVisible(); await expect(page.getByText('Media al mes')).toHaveCount(0); await shot(page, info, '15-vacio'); await seed(api, [{ amount: 500, date: new Date().toISOString().slice(0, 10), category: 'cat-casa' }]); await page.reload(); await page.getByRole('link', { name: /Casa/ }).click(); await expect(page).toHaveURL(/movimientos\?categoria=cat-casa/); expect(errors).toEqual([]);
});
