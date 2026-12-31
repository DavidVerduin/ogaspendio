import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { airplane, APP, helper, home, installed, online, open, photo, reset, screen, sh, sleep, stop, touch, until, upgrade } from './movil.mjs';
import { createServer, spend } from './servidor.mjs';

const server = createServer(4730);
before(async () => { helper(); await server.start(); }); after(() => server.end()); afterEach(() => airplane(false));
/** Los tutoriales se ofrecen solos con una cuenta nueva. */
const skip = async (app) => { for (let i = 0; i < 12; i++, await sleep(250)) if ((await app.text()).includes('No ofrecer más tutoriales')) return app.tap('No ofrecer más tutoriales'); };

test('T32 · se instala y se abre sin conexión', async () => {
  reset(1); airplane(true); const app = await open(); await app.see('Dirección de tu servidor');
  assert.equal(await app.eval('navigator.onLine'), false); assert.equal(await app.eval('Capacitor.isNativePlatform()'), true); photo('01-entrar'); app.close(); airplane(false); await online();
});

test('T32 · entra en un servidor de casa sin cifrar, apunta sin red y lo envía al volver', async () => {
  reset(1); let app = await open(); await server.enter(app, 'no-es-esta'); await app.see('incorrectos'); await server.enter(app); await skip(app); await app.see('Al día'); photo('02-inicio');
  assert.ok(await app.eval("parseInt(getComputedStyle(document.querySelector('nav')).paddingBottom) > 20 && parseInt(document.documentElement.style.getPropertyValue('--safe-area-inset-top')) > 20"), 'deja sitio a las barras del móvil');
  airplane(true); await spend(app, '12,5', 'Casa'); await app.see('pendiente'); app.close(); stop(); app = await open(); await app.see('12,50'); photo('03-sin-red'); airplane(false); await online(); await app.see('Al día');
  await server.halt(); await spend(app, '7', 'Ocio'); await app.see('pendiente'); await server.start(); await app.see('Al día');
  // Se retira desde otro navegador: vuelve a pedir la contraseña y no pierde lo que había.
  const { devices } = await server.web('GET', '/auth/devices'); await server.web('DELETE', `/auth/devices/${devices.find((d) => d.kind === 'app').id}`); app.close(); stop(); app = await open(); await app.tap('Entra para sincronizar'); await server.enter(app); await app.see('Al día'); await app.see('12,50'); app.close();
});

test('T32 · una versión nueva se instala encima sin perder la cuenta ni lo apuntado', async () => {
  reset(1); let app = await open(); await server.enter(app); await skip(app); await app.see('Al día'); airplane(true); await spend(app, '3', 'Casa'); await app.see('pendiente'); await sleep(1500); app.close(); stop();
  upgrade(2); assert.equal(installed(), 2); app = await open(); await app.see('pendiente'); airplane(false); await online(); await app.see('Al día'); app.close();
});

test('T32 · «atrás» cierra lo abierto, vuelve de pantalla y nunca cierra la aplicación; el CSV se guarda en el móvil', async () => {
  reset(1); const app = await open(), back = () => { sh('input keyevent KEYCODE_BACK'); return sleep(500); }; await server.enter(app); await skip(app); await app.see('Al día');
  await app.tap('Apuntar gasto'); await app.tap('Fecha: '); await until('se abre el calendario', () => app.eval("!!document.querySelector('dialog[open]')")); await back(); await until('se cierra', () => app.eval("!document.querySelector('dialog[open]') && location.pathname === '/nuevo/gasto'")); await back(); await until('vuelve al inicio', () => app.eval("location.pathname === '/'"));
  await app.eval('window.same = true'); await back(); await until('queda detrás', () => !sh('dumpsys activity activities | grep -m1 topResumedActivity').includes(APP)); app.close(); const again = await open(); assert.equal(await again.eval('window.same'), true, 'sigue donde estaba');
  await again.eval("document.querySelector('a[href=\"/ajustes\"]').click()"); await again.see('Versión 1.0.1'); await again.eval("document.querySelector('a[href=\"/datos\"]').click()"); await again.tap('Exportar'); await until('pregunta dónde guardarlo', () => screen().some((n) => n.from !== APP && /ogaspendio-.*\.csv/.test(n.text))); photo('04-guardar'); await touch(/^(guardar|save)$/i); await again.see('Guardado');
  assert.match(sh('cat /sdcard/Download/ogaspendio-*.csv | head -3'), /Casa|Ocio/); sh('rm -f /sdcard/Download/ogaspendio-*.csv'); again.close(); await home();
});
