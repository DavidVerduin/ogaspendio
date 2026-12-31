import { expect } from '@playwright/test';
import { stampOf } from '../../shared/src/hlc.js';
import { createOp, OP_VERSION } from '../../shared/src/ops.js';
import { newUser, seed, settled, shot, synced, test, uniq } from './helpers';

const NOW = new Date('2026-12-16T12:00:00+01:00');

test('lo que venía de varias cuentas se junta: mismo saldo, sin traspasos y sin preguntar', async ({ browser }, info) => {
  const { page, api, errors } = await newUser(browser, info), group = uniq('grupo-'), dev = 'pruebacuenta', make = (e: string, id: string, f: Record<string, unknown>, n: number) => createOp(e, id, f, { id: uniq('op-'), group, stamp: stampOf(NOW.getTime(), n, dev) }), move = uniq('mov-');
  const ops = [make('account', 'cuenta-vieja', { name: 'Hucha', icon: 'wallet', color: '#4a7fd6', initial: 5_000 }, 0), make('movement', move, { type: 'expense', amount: 1_200, date: '2026-12-15', account: 'cuenta-vieja', tags: ['cat-ocio'], note: 'cine' }, 1), make('movement', uniq('mov-'), { type: 'transfer', amount: 77_700, date: '2026-12-15', account: 'cuenta-vieja', toAccount: 'cuenta-efectivo', note: 'traspasado' }, 2)];
  const r = await (await api.post('/api/sync', { data: { v: OP_VERSION, device: dev, cursor: 0, groups: [{ group, ops }] } })).json(); expect(r.acks[0].error).toBeUndefined(); await seed(api, [{ amount: 10_000, date: '2026-12-01', type: 'income' }, { amount: 900, date: '2026-12-20' }]);
  await page.clock.setFixedTime(NOW); await page.goto('/'); await expect(page.locator('move-row')).toHaveCount(3); await expect(page.getByText('traspasado')).toHaveCount(0); await expect(page.locator('ui-donut .net dd')).toHaveText('79,00 €'); await expect(page.getByText('Hucha')).toHaveCount(0);
  await page.goto('/estadisticas'); await expect(page.getByRole('region', { name: 'Saldo' })).toContainText('138,00 €'); await shot(page, info, '28-saldo'); // 50 de antes, 100 de ingreso y 12 de gasto; lo del día 20 aún no
  await page.goto('/movimientos'); await expect(page.locator('move-row')).toHaveCount(3); await page.getByLabel('Buscar').fill('777'); await expect(page.locator('move-row')).toHaveCount(0); await page.getByLabel('Buscar').fill('hucha'); await expect(page.locator('move-row')).toHaveCount(0); await page.getByLabel('Buscar').fill('cine'); await page.locator('move-row').getByRole('link').click();
  await expect(page.getByRole('radio')).toHaveCount(2); await expect(page.getByRole('combobox')).toHaveCount(0); await page.getByLabel('Nota').fill('teatro'); await page.getByRole('button', { name: 'Guardar cambios' }).click(); await expect(page.getByText('Gasto de 12,00 € guardado')).toBeVisible(); await settled(page);
  const all = (await (await api.post('/api/sync', { data: { v: OP_VERSION, device: 'otraprueba', cursor: 0, groups: [] } })).json()).ops.map((x: any) => x.op ?? x).filter((o: any) => o.entityId === move); expect(all.at(-1).after, 'guardar no cambia la cuenta que tenía').toEqual({ note: 'teatro' }); expect(errors).toEqual([]);
});

test('los enlaces antiguos no se quedan en blanco', async ({ browser }, info) => {
  const { page } = await newUser(browser, info); for (const u of ['/cuentas', '/cuentas/nueva', '/cuentas/cuenta-efectivo']) { await page.goto(u); await expect(page).toHaveURL('/'); await expect(synced(page)).toBeVisible(); }
  await page.goto('/nuevo/transferencia'); await expect(page.getByRole('radio', { name: 'Gasto' })).toBeChecked(); await page.goto('/ajustes'); await expect(page.getByRole('link', { name: 'Cuentas' })).toHaveCount(0);
});
