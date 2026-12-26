/**
 * Reloj lógico híbrido. Una marca es `<milisegundos>-<contador>-<dispositivo>`, en base 36 y con ancho fijo,
 * así que ordenar marcas es comparar textos. Nunca retrocede aunque la hora del equipo sí lo haga.
 */
const MS = 9, N = 4, RE = /^([0-9a-z]{9})-([0-9a-z]{4})-([0-9a-z]{6,32})$/;
export const DEVICE = /^[0-9a-z]{6,32}$/;
/** Cuánto puede adelantarse una marca al servidor antes de rechazarla. */
export const MAX_AHEAD_MS = 5 * 60_000;

/** Autor de los movimientos que crea una regla: es el mismo en todos los dispositivos. Ninguno real puede llamarse así. */
export const RULE_DEVICE = 'regla00';

/** @param {number} ms @param {number} n @param {string} device */
export const stampOf = (ms, n, device) => `${ms.toString(36).padStart(MS, '0')}-${n.toString(36).padStart(N, '0')}-${device}`;
/** @param {unknown} s @returns {{ ms: number, n: number, device: string } | null} */
export function parseStamp(s) {
  const m = typeof s === 'string' ? RE.exec(s) : null;
  return m && { ms: parseInt(m[1], 36), n: parseInt(m[2], 36), device: m[3] };
}
/** @param {string} s */
export const deviceOf = (s) => s.slice(MS + N + 2);
/** @param {string} s */
export const msOf = (s) => parseInt(s.slice(0, MS), 36);

/**
 * @param {{ device: string, now?: () => number, last?: string | null }} o
 */
export function createClock({ device, now = Date.now, last = null }) {
  if (!DEVICE.test(device)) throw new Error('Dispositivo no válido');
  let ms = 0, n = 0;
  /** Adelanta el reloj hasta una marca vista: lo siguiente que se haga aquí será posterior. @param {string | null} stamp */
  const observe = (stamp) => {
    const p = parseStamp(stamp);
    if (p && (p.ms > ms || (p.ms === ms && p.n > n))) { ms = p.ms; n = p.n; }
  };
  observe(last);
  return {
    observe,
    next() {
      const t = now();
      if (t > ms) { ms = t; n = 0; } else if (++n >= 36 ** N) { ms++; n = 0; }
      return stampOf(ms, n, device);
    },
  };
}
