/**
 * Cola de la medición de uso. Va aparte de la de los datos y nunca lanza errores: si falla, se pierde una medición, no un gasto.
 * Cada elemento tiene su propia clave, así dos pestañas no se pisan.
 */
import { validAfter, validAttempt } from '../src/usage.js';

const STALE_MS = 30 * 60_000;
/** @typedef {import('../src/usage.js').Attempt} Attempt */

/**
 * @param {{ storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>, prefix: string, send: (items: any[]) => Promise<boolean>, now?: () => number, max?: number, batch?: number }} o
 *   `send` devuelve false si hay que reintentarlo más tarde
 */
export function createUsageQueue({ storage, prefix, send, now = Date.now, max = 300, batch = 40 }) {
  const ready = `${prefix}.listo.`, draft = `${prefix}.borrador.`;
  let n = 0, busy = false;
  /** @template T @param {() => T} fn @param {T} def */
  const safe = (fn, def) => { try { return fn(); } catch { return def; } };
  /** @param {string} start */
  const keys = (start) => safe(() => { const out = []; for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k?.startsWith(start)) out.push(k); } return out.sort(); }, /** @type {string[]} */ ([]));
  /** @param {string} k */
  const read = (k) => safe(() => JSON.parse(storage.getItem(k) ?? 'null'), null);
  /** @param {string} k */
  const drop = (k) => safe(() => storage.removeItem(k), undefined);
  /** @param {any} item */
  function add(item) {
    const list = keys(ready);
    for (const k of list.slice(0, Math.max(0, list.length - max + 1))) drop(k); // lleno: fuera lo más antiguo
    safe(() => storage.setItem(`${ready}${String(now()).padStart(15, '0')}-${String(n++).padStart(6, '0')}-${item.id}`, JSON.stringify(item)), undefined);
  }
  return {
    /** Guarda el intento en curso por si la aplicación se cierra. @param {Attempt} x */
    keep: (x) => safe(() => storage.setItem(draft + x.id, JSON.stringify({ at: now(), x })), undefined),
    /** Un intento que no cuenta. @param {string} id */
    forget: (id) => drop(draft + id),
    /** @param {Attempt | import('../src/usage.js').After} item */
    push(item) { if ('steps' in item) drop(draft + item.id); add(item); },
    /** Los intentos que quedaron a medias hace rato cuentan como abandonados. */
    collect() { for (const k of keys(draft)) { const d = read(k); if (d && now() - d.at < STALE_MS) continue; drop(k); if (d) add({ ...d.x, result: 'abandoned' }); } },
    async flush() {
      if (busy) return; busy = true;
      try {
        for (let list = keys(ready); list.length; list = keys(ready)) {
          const part = list.slice(0, batch), items = part.map(read).filter((x) => validAttempt(x) || validAfter(x));
          if (items.length && !(await send(items))) return;
          part.forEach(drop);
          if (keys(ready)[0] === part[0]) return; // no se ha podido borrar: no insistir sin fin
        }
      } catch { /* se reintentará */ } finally { busy = false; }
    },
    clear() { for (const k of [...keys(ready), ...keys(draft)]) drop(k); },
    get size() { return keys(ready).length; },
  };
}
