/** Fechas como `AAAA-MM-DD`, sin horas: el día en que se apunta un gasto no cambia al viajar. Las cuentas se hacen en UTC. */
const DAY = 864e5;
/** @param {string} d */
const utc = (d) => Date.parse(d + 'T00:00:00Z');
/** @param {number} ms */
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** El día de hoy según la hora local. @param {Date} [now] */
export const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
/** @param {string} d @param {number} n */
export const addDays = (d, n) => iso(utc(d) + n * DAY);
/** @param {string} a @param {string} b días de `a` a `b` */
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
/** @param {string} d @param {Intl.DateTimeFormatOptions} o */
export const format = (d, o) => new Intl.DateTimeFormat('es-ES', { ...o, timeZone: 'UTC' }).format(utc(d));
/** «Hoy», «Ayer», «Lunes, 21 de diciembre». El año solo si no es el actual. @param {string} d @param {string} now */
export function dayName(d, now) {
  const n = daysBetween(d, now);
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Ayer';
  if (n === -1) return 'Mañana';
  const s = format(d, { weekday: 'long', day: 'numeric', month: 'long', ...(d.slice(0, 4) === now.slice(0, 4) ? {} : { year: 'numeric' }) });
  return s[0].toUpperCase() + s.slice(1);
}
/** «hoy», «mañana», «30 dic», «9 ene 2027»: para seguir a otra palabra. @param {string} d @param {string} now */
export const shortDay = (d, now) => (d === now ? 'hoy' : d === addDays(now, 1) ? 'mañana' : format(d, { day: 'numeric', month: 'short', ...(d.slice(0, 4) === now.slice(0, 4) ? {} : { year: 'numeric' }) }));
