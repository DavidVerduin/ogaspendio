import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { adb, installed, open, photo, reset, sh, until, upgrade } from './movil.mjs';
import { createServer } from './servidor.mjs';

const server = createServer(4732, { APK_CODE: '2' });
before(() => server.start()); after(() => server.end());

test('T32 · encuentra la versión nueva en su servidor, abre la descarga y, ya actualizada, deja de avisar', async () => {
  reset(1); let app = await open(); await server.enter(app); await app.tap('No ofrecer más tutoriales'); await app.see('Hay una versión nueva, la 1.0.2'); photo('10-version');
  adb('logcat', '-c'); await app.tap('Descargar'); await until('se pide abrir la descarga', () => /github\.com/.test(sh('logcat -d | grep -iE "action.VIEW|ActivityNotFound" || true'))); app.close();
  upgrade(2); app = await open(); assert.equal(installed(), 2); await app.see('Al día'); assert.ok(!(await app.text()).includes('Hay una versión nueva')); app.close();
});
