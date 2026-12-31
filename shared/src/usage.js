/**
 * Medición de uso: qué se registra al apuntar o modificar un movimiento.
 * Solo admite lo que está en estas listas. Nunca importes, notas, nombres ni qué tecla se tocó.
 */
import { isDate } from './schema.js';

export const MODES = ['create', 'edit'], TYPES = ['expense', 'income', 'transfer'], ORIGINS = ['inicio', 'lista', 'atajo', 'directo', 'otra'], DEVICES = ['movil', 'tableta', 'ordenador'];
export const RESULTS = ['saved', 'cancelled', 'deleted', 'abandoned'], AFTER = ['undone', 'corrected'];
// «categoria» es elegir un tag: conserva el nombre para poder comparar con lo medido antes. «varios», querer más de uno.
export const CONTROLS = ['cifra', 'calculo', 'borrar', 'categoria', 'varios', 'fecha', 'cuenta', 'destino', 'nota', 'tipo', 'guardar'], ACTIONS = ['tap', 'fill', 'fix', 'clear'];
export const MAX_STEPS = 60, MAX_MS = 6 * 3600_000;
const VERSION = /^[0-9a-z.-]{1,20}$/, UID = /^[A-Za-z0-9_-]{8,40}$/;

/** @typedef {{ c: string, a: string, t: number, n: number }} Step control, acción, milisegundos desde el inicio y repeticiones seguidas */
/** @typedef {{ id: string, day: string, mode: string, type: string, origin: string, device: string, online: boolean, version: string, ms: number, result: string, steps: Step[] }} Attempt */
/** @typedef {{ id: string, after: string }} After lo que pasó con un intento ya guardado */

const ATTEMPT = ['id', 'day', 'mode', 'type', 'origin', 'device', 'online', 'version', 'ms', 'result', 'steps'];
/** @param {any} o @param {string[]} keys */
const exact = (o, keys) => o !== null && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
/** @param {unknown} v @param {number} min @param {number} max */
const int = (v, min, max) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;

/** @param {any} x @returns {x is Attempt} */
export function validAttempt(x) {
  return exact(x, ATTEMPT) && typeof x.id === 'string' && UID.test(x.id) && isDate(x.day) && MODES.includes(x.mode) && TYPES.includes(x.type) && ORIGINS.includes(x.origin) && DEVICES.includes(x.device)
    && typeof x.online === 'boolean' && typeof x.version === 'string' && VERSION.test(x.version) && int(x.ms, 0, MAX_MS) && RESULTS.includes(x.result) && Array.isArray(x.steps) && x.steps.length <= MAX_STEPS
    && x.steps.every((/** @type {any} */ s) => exact(s, ['c', 'a', 't', 'n']) && CONTROLS.includes(s.c) && ACTIONS.includes(s.a) && int(s.t, 0, MAX_MS) && int(s.n, 1, 1000));
}
/** @param {any} x @returns {x is After} */
export const validAfter = (x) => exact(x, ['id', 'after']) && typeof x.id === 'string' && UID.test(x.id) && AFTER.includes(x.after);

/** Toques de un intento, contando el que abre la pantalla. @param {{ steps: Step[], origin: string }} x */
export const tapsOf = (x) => x.steps.reduce((a, s) => a + s.n, x.origin === 'directo' ? 0 : 1);

/**
 * Graba un intento. El tiempo se detiene mientras la aplicación está en segundo plano.
 * @param {Omit<Attempt, 'ms' | 'result' | 'steps'>} head @param {() => number} now
 */
export function createAttempt(head, now) {
  /** @type {Step[]} */
  const steps = [];
  /** @type {Set<string>} */
  const touched = new Set();
  let type = head.type, before = 0, since = now(), paused = false;
  const elapsed = () => Math.min(MAX_MS, Math.max(0, Math.round(before + (paused ? 0 : now() - since))));
  /** @param {string} c @param {string} a */
  const add = (c, a) => {
    const last = steps.at(-1);
    if (last && last.c === c && last.a === a) last.n = Math.min(1000, last.n + 1);
    else if (steps.length < MAX_STEPS) steps.push({ c, a, t: elapsed(), n: 1 });
  };
  return {
    /** @param {string} control */
    tap: (control) => add(control, 'tap'),
    /** Campo cambiado. `empty`: se ha quedado sin valor. Al modificar, cualquier cambio es una corrección. @param {string} control @param {boolean} [empty] */
    field(control, empty = false) { add(control, empty ? 'clear' : touched.has(control) || head.mode === 'edit' ? 'fix' : 'fill'); touched.add(control); },
    /** @param {string} t */
    setType(t) { type = t; },
    pause() { if (!paused) { before += now() - since; paused = true; } },
    resume() { if (paused) { since = now(); paused = false; } },
    /** @param {string} result @returns {Attempt} */
    end: (result) => ({ ...head, type, ms: elapsed(), result, steps: steps.map((s) => ({ ...s })) }),
  };
}
