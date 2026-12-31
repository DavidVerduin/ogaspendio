import { expect } from '@playwright/test';
import { androidApp, newUser, shot, spend, synced, test } from './helpers';

const access = (p: any) => p.evaluate(() => JSON.parse(localStorage.getItem('ogaspendio.acceso') ?? 'null'));

test('entra en su servidor, sigue dentro sin red y recuerda la dirección al salir', async ({ browser }, info) => {
  const { username } = await newUser(browser, info), a = await androidApp(browser, info), { page } = a, base = info.project.use.baseURL!;
  await page.goto('/'); await expect(page).toHaveURL(/entrar/); await shot(page, info, 'T32-entrar');
  const enter = async (server: string) => { await page.getByLabel('Dirección de tu servidor').fill(server); await page.getByLabel('Usuario').fill(username); await page.getByLabel('Contraseña').fill('password-1'); await page.getByRole('button', { name: 'Entrar', exact: true }).click(); };
  await enter('http://ejemplo.com'); await expect(page.getByRole('alert')).toContainText('tiene que empezar por https://');
  await page.route('**/api/auth/login', (r) => r.abort()); await enter(new URL(base).host); await expect(page.getByRole('alert')).toHaveText('Sin conexión con el servidor'); await page.unroute('**/api/auth/login');
  await page.route('**/api/auth/login', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Otra cosa</h1>' })); await enter(new URL(base).host); await expect(page.getByRole('alert')).toHaveText('Ahí no contesta Ogaspendio. Revisa la dirección'); await page.unroute('**/api/auth/login');
  await enter(new URL(base).host); await expect(page).toHaveURL('/'); await spend(page, '12', 'Casa'); await expect(synced(page)).toBeVisible();
  expect(await access(page)).toEqual({ server: base, key: expect.stringMatching(/^[\w-]{43}$/) }); expect(await a.ctx.cookies(), 'la llave no va en una cookie').toEqual([]);
  await page.route('**/api/**', (r) => r.abort()); await page.reload(); await expect(page.locator('move-row')).toHaveCount(1); await page.unroute('**/api/**');
  await page.goto('/cuenta'); await page.getByRole('button', { name: 'Cerrar sesión' }).click(); await expect(page).toHaveURL(/entrar/);
  expect((await access(page)).key).toBe(''); await expect(page.getByLabel('Dirección de tu servidor')).toHaveValue(base); expect(a.errors).toEqual([]);
});

test('cambiar la contraseña no la echa, y desde la web se retira', async ({ browser }, info) => {
  const web = await newUser(browser, info), { page, enter } = await androidApp(browser, info); await enter(web.username); const before = (await access(page)).key;
  await page.goto('/cuenta'); await page.getByLabel('Contraseña actual').fill('password-1'); await page.getByLabel(/Contraseña nueva/).fill('password-2'); await page.getByRole('button', { name: 'Cambiar contraseña' }).click(); await expect(page.getByText('Contraseña cambiada')).toBeVisible();
  expect((await access(page)).key).not.toBe(before); await page.goto('/'); await spend(page, '3', 'Ocio'); await expect(synced(page)).toBeVisible();
  expect((await web.api.post('/api/auth/login', { data: { username: web.username, password: 'password-2', label: 'Portátil · Firefox' } })).ok()).toBe(true); await web.page.goto('/cuenta');
  const list = web.page.getByRole('list', { name: 'Dispositivos' }); await expect(list.getByRole('listitem')).toHaveCount(2); await expect(list.getByRole('listitem', { name: '' }).filter({ hasText: 'Este dispositivo' })).toContainText('Portátil · Firefox'); await shot(web.page, info, 'T32-dispositivos');
  web.page.on('dialog', (d) => d.accept()); await list.getByRole('button', { name: /Retirar .*aplicación/ }).click(); await expect(list.getByRole('listitem')).toHaveCount(1);
  await page.reload(); await expect(page.getByRole('button', { name: /Entra para sincronizar/ }).filter({ visible: true }).first()).toBeVisible(); expect(web.errors).toEqual([]);
});

test('avisa de que hay otra versión hasta que se le dice que ahora no', async ({ browser }, info) => {
  const { username } = await newUser(browser, info), { page, enter } = await androidApp(browser, info, 3); let apk: number | null = 3; await page.route('**/api/version', (r) => r.fulfill({ json: { apk } }));
  const notice = page.getByRole('status').filter({ hasText: 'versión nueva' }); await enter(username); await expect(notice).toHaveCount(0);
  apk = 4; await page.reload(); await expect(notice).toContainText('1.0.4'); await expect(notice.getByRole('link', { name: 'Descargar' })).toHaveAttribute('href', /releases\/latest\/download\/ogaspendio\.apk$/); await shot(page, info, 'T32-version');
  await notice.getByRole('button', { name: 'Ahora no' }).click(); await expect(notice).toHaveCount(0); await page.reload(); await expect(synced(page)).toBeVisible(); await expect(notice).toHaveCount(0);
  apk = 5; await page.reload(); await expect(notice).toContainText('1.0.5'); await page.goto('/ajustes'); await expect(page.getByText('Versión 1.0.3')).toBeVisible(); await expect(page.getByRole('link', { name: /para Android/ })).toHaveCount(0);
});

test('«atrás» cierra lo abierto, vuelve de pantalla y deja la aplicación en segundo plano', async ({ browser }, info) => {
  const { username } = await newUser(browser, info), { page, enter, back } = await androidApp(browser, info); await enter(username); expect(await back()).toBe('fuera');
  await page.getByRole('link', { name: 'Apuntar gasto' }).filter({ visible: true }).first().click(); await expect(page).toHaveURL(/nuevo\/gasto/); await page.getByRole('button', { name: 'Fecha: ' }).click(); await expect(page.getByRole('dialog')).toBeVisible();
  expect(await back()).toBe('hecho'); await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page).toHaveURL(/nuevo\/gasto/); expect(await back()).toBe('atras'); await expect(page).toHaveURL('/');
});

test('guarda el CSV donde se le diga y pinta los iconos de las barras según el tema', async ({ browser }, info) => {
  const { username } = await newUser(browser, info), { page, enter, last } = await androidApp(browser, info); await enter(username); await spend(page, '12', 'Casa');
  await page.goto('/datos'); await page.getByRole('button', { name: /Exportar|Descargar/ }).click(); await expect(page.getByText('Guardado', { exact: true })).toBeVisible();
  const file = await last('Files.save'); expect(file).toMatchObject({ name: expect.stringMatching(/^ogaspendio-\d{4}-\d\d-\d\d\.csv$/), type: 'text/csv' }); expect(file.text).toContain('Casa'); expect(await last('Screen.bars')).toEqual({ dark: false });
  await page.emulateMedia({ colorScheme: 'dark' }); await page.reload(); await expect.poll(() => last('Screen.bars')).toEqual({ dark: true });
});

test('la web ofrece la aplicación de Android', async ({ browser }, info) => {
  const { page, errors } = await newUser(browser, info); await page.goto('/ajustes'); await expect(page.getByRole('link', { name: /para Android/ })).toHaveAttribute('href', /ogaspendio\.apk$/); await expect(page.getByText(/^Versión/)).toHaveCount(0); expect(errors).toEqual([]);
});
