/**
 * Decide cuándo sincronizar: al momento tras un cambio, cada cierto tiempo, y con esperas crecientes si falla.
 * @param {{ sync: () => Promise<void>, onState?: (s: { busy: boolean, error: any, lastOk: number | null }) => void, everyMs?: number, maxMs?: number, now?: () => number,
 *   timers?: { set: (f: () => void, ms: number) => any, clear: (id: any) => void } }} o
 */
export function createScheduler({ sync, onState = () => {}, everyMs = 60_000, maxMs = 5 * 60_000, now = Date.now, timers = { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id) } }) {
  let fails = 0, busy = false, again = false, stopped = false;
  /** @type {any} */
  let timer = null;
  /** @type {number | null} */
  let lastOk = null;
  const plan = (/** @type {number} */ ms) => { timers.clear(timer); if (!stopped) timer = timers.set(go, ms); };
  async function go() {
    if (stopped) return;
    if (busy) { again = true; return; }
    timers.clear(timer); busy = true; again = false; onState({ busy, error: null, lastOk });
    /** @type {any} */
    let error = null;
    try { await sync(); fails = 0; lastOk = now(); } catch (e) { error = e; fails++; }
    busy = false; onState({ busy, error, lastOk });
    // Sin sesión no sirve de nada insistir: se reanuda al volver a entrar.
    if (error?.status === 401) return;
    if (again && !error) go(); else plan(error ? Math.min(maxMs, 2000 * 2 ** (fails - 1)) : everyMs);
  }
  return { /** Sincroniza ya (cambio nuevo, vuelta de la red, aplicación en primer plano). */ now: go, stop() { stopped = true; timers.clear(timer); } };
}
