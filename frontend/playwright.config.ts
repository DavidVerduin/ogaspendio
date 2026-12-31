import { defineConfig } from '@playwright/test';

/** Las pruebas, el servidor y el navegador miran el mismo reloj: sin esto, entre las 00:00 y la 01:00 cada uno creía estar en un día distinto. */
const ZONE = process.env['TZ'] = 'Europe/Madrid';

/** Servidor real con base temporal y el build de Angular. Cada prueba corre en móvil y PC con Chromium, y en móvil con WebKit. */
const PORT = 4700, OGACOUNT = 4701;
const size = (width: number, height: number, touch: boolean) => ({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
export default defineConfig({
  testDir: './e2e', timeout: 45_000, workers: process.env['PW_WORKERS'] ? Number(process.env['PW_WORKERS']) : 2, fullyParallel: true, retries: 0, reporter: [['list']],
  snapshotPathTemplate: '{testDir}/capturas/{arg}-{projectName}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' } },
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off', locale: 'es-ES', timezoneId: ZONE },
  projects: [
    { name: 'movil', use: { browserName: 'chromium', ...size(390, 844, true) } },
    { name: 'pc', use: { browserName: 'chromium', ...size(1280, 800, false) } },
    { name: 'webkit', use: { browserName: 'webkit', ...size(390, 844, true) } },
  ],
  // El Ogacount de mentira es el mismo que usan las pruebas del servidor.
  webServer: [{ command: 'node ../backend/test/ogacount-falso.js', url: `http://localhost:${OGACOUNT}/api/v1/health`, reuseExistingServer: false, env: { PORT: String(OGACOUNT) } }, {
    command: 'rm -rf /tmp/oga-e2e && node --disable-warning=ExperimentalWarning ../backend/src/server.js',
    url: `http://localhost:${PORT}/api/health`, reuseExistingServer: false,
    env: { PORT: String(PORT), DATA_DIR: '/tmp/oga-e2e', ADMIN_PASSWORD: 'admin-pass-1', LOGIN_MAX_ATTEMPTS: '1000', SIGNUP_MAX_PER_HOUR: '10000', OGACOUNT_URL: `http://localhost:${OGACOUNT}`, STATIC_DIR: 'dist/frontend/browser' },
  }],
});
