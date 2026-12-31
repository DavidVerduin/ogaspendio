/** Maneja un móvil (emulado o por cable) desde fuera: `adb` para el sistema y el protocolo de Chrome para la interfaz de la APK. Sin dependencias. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export const APP = 'io.github.davidverduin.ogaspendio';
export const OUT = 'test-results/android';
const run = (args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64e6, timeout: 120_000, stdio: ['ignore', 'pipe', 'pipe'] });
export const adb = (...a) => run(a);
/** Orden dentro del móvil. */
export const sh = (cmd) => run(['shell', cmd]).replaceAll('\r', '').trim();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
/** Repite `fn` hasta que devuelva algo. Con lo último que ha pasado en el mensaje si no lo consigue. */
export async function until(what, fn, ms = 20_000, every = 250) {
  let last;
  for (const end = Date.now() + ms; Date.now() < end; await sleep(every)) { try { const r = await fn(); if (r) return r; last = r; } catch (e) { last = e.message; } }
  const name = `fallo-${++failed}`; try { photo(name); fs.writeFileSync(`${OUT}/${name}.txt`, run(['logcat', '-d', '-b', 'all', '-t', '6000'])); } catch { /* sin móvil no hay captura */ }
  throw new Error(`no se cumple: ${what}. Lo último: ${JSON.stringify(last)}. Captura: ${name}`);
}

export const apk = (code) => `test-results/apk/ogaspendio-debug-${code}.apk`;
/** Deja la aplicación recién instalada, sin datos. */
export function reset(code = 1) { try { adb('uninstall', APP); } catch { /* no estaba */ } adb('install', '-r', apk(code)); }
export const upgrade = (code) => adb('install', '-r', apk(code));
export const installed = () => Number(/versionCode=(\d+)/.exec(sh(`dumpsys package ${APP}`))?.[1]);
export const stop = () => sh(`am force-stop ${APP}`);
export const pid = () => { try { return sh(`pidof ${APP}`); } catch { return ''; } };
export function airplane(on) { sh(`cmd connectivity airplane-mode ${on ? 'enable' : 'disable'}`); }
/** Con red de verdad: tarda unos segundos en volver tras el modo avión. */
export const online = () => until('hay red', () => /VALIDATED|CONNECTED/.test(sh('dumpsys connectivity | grep -m1 "Active default network"; dumpsys connectivity | grep -m3 NetworkAgentInfo')), 40_000);

export function photo(name) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(`${OUT}/${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 })); }

/** Con el móvil desbloqueado, abre la aplicación y se conecta a su interfaz. */
export async function open() { await unlock(); sh(`am start -W -n ${APP}/.MainActivity`); return web(); }
export async function web() {
  const id = await until('la aplicación está en marcha', pid);
  const port = adb('forward', 'tcp:0', `localabstract:webview_devtools_remote_${id}`).trim();
  const target = await until('la interfaz responde', async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && t.url.startsWith('https://localhost')));
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = () => ko(new Error('no se puede hablar con la interfaz')); });
  let n = 0; const waiting = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data), w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); if (m.error) w.ko(new Error(m.error.message)); else w.ok(m.result); };
  ws.onclose = () => { for (const w of waiting.values()) w.ko(new Error('la interfaz se ha cerrado')); waiting.clear(); };
  // Con tope: una interfaz tapada o bloqueada no contesta a los toques, y la prueba esperaría para siempre.
  const send = (method, params = {}) => new Promise((ok, ko) => {
    const id = ++n, late = setTimeout(() => { waiting.delete(id); ko(new Error(`la interfaz no contesta a ${method}`)); }, 30_000), end = (f) => (x) => { clearTimeout(late); f(x); };
    waiting.set(id, { ok: end(ok), ko: end(ko) }); ws.send(JSON.stringify({ id, method, params }));
  });
  const page = {
    send,
    async eval(expression) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    text: () => page.eval('document.body.innerText'),
    see: (what) => until(`se ve «${what}»`, async () => { const t = await page.text(); return typeof what === 'string' ? t.includes(what) : what.test(t); }),
    /** Toca un botón, enlace o casilla por su nombre accesible, como un dedo: falla si algo lo tapa. */
    async tap(name) {
      const where = () => page.eval(`(() => { const w = ${JSON.stringify(name)}, l = [...document.querySelectorAll('button,a,input,label:has(input[type=file],input[type=checkbox],input[type=radio]),[role=button],[role=radio]')].filter((e) => e.getClientRects().length && !e.disabled);
        const e = l.find((e) => (e.getAttribute('aria-label') ?? e.innerText ?? '').trim() === w) ?? l.find((e) => (e.getAttribute('aria-label') ?? e.innerText ?? '').includes(w)); if (!e) return null;
        if (getComputedStyle(e).pointerEvents === 'none') return null; // recolocándose
        for (const block of ['nearest', 'center']) { e.scrollIntoView({ block }); const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2, top = document.elementFromPoint(x, y); if (top && (e.contains(top) || top.contains(e))) return { x, y }; } // pegado abajo, lo tapa la barra
        return null; })()`);
      // Quieto: nada más abrir, la interfaz aún se está colocando entre las barras del móvil y el dedo caería en otro sitio.
      const at = await until(`se puede tocar «${name}»`, async () => { const a = await where(); if (!a) return null; await sleep(120); const b = await where(); return b && a.x === b.x && a.y === b.y ? b : null; });
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(80);
    },
    close() { ws.close(); try { adb('forward', '--remove', `tcp:${port}`); } catch { /* ya no está */ } },
  };
  await until('la interfaz ha cargado', () => page.eval('document.readyState === "complete" && document.querySelector("app-root")?.innerText.length > 0'));
  return page;
}

const HELPER = 'io.github.davidverduin.ogaspendio.ayudante';
/** Lo que se lee en toda la pantalla, no solo en la aplicación: [{ text, from, x, y }]. */
export function screen() {
  const out = sh(`am instrument -w ${HELPER}/ayudante.Screen`), json = /INSTRUMENTATION_RESULT: screen=(.*)/.exec(out)?.[1];
  if (!json) throw new Error(`no se puede leer la pantalla: ${out.slice(0, 400)}`);
  return JSON.parse(json);
}
export const helper = () => adb('install', '-r', 'test-results/apk/ayudante.apk');
/** Toca algo de fuera de la aplicación, aunque ella tenga un botón que se llame igual: un botón de una notificación, un aviso del sistema… Sin mirar mayúsculas: según el móvil, Android las cambia. */
export async function touch(text) {
  const at = await until(`se lee «${text}»`, () => screen().find((n) => n.from !== APP && (typeof text === 'string' ? n.text.toLowerCase() === text.toLowerCase() : text.test(n.text))));
  sh(`input tap ${at.x} ${at.y}`); await sleep(400);
}
/** Con pausa: si se vuelve enseguida, el móvil emulado se atasca dibujando, con cualquier aplicación, y Android la cierra. */
export const home = () => { sh('input keyevent KEYCODE_HOME'); return sleep(1500); };
export async function unlock() {
  sh('input keyevent KEYCODE_WAKEUP'); // apagada y sin bloqueo también vale para Android, pero no contesta a los toques
  await until('el móvil está desbloqueado', () => { if (!/mIsShowing=true/.test(sh('dumpsys window policy'))) return true; sh('wm dismiss-keyguard'); return false; }, 30_000, 700); await sleep(300);
}
