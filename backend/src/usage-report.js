/** Resumen de la medición de uso para el administrador. Recibe filas de `usage` y no sabe nada de la base de datos: así se comprueba a mano. */

/** Teclear, calcular y borrar es una sola cosa: poner el importe. */
const STEP = { cifra: 'importe', calculo: 'importe', borrar: 'importe' };
const FIELDS = ['nota', 'fecha', 'cuenta', 'destino', 'categoria'];
const TOP = 8;

/** Percentil por rango más cercano: siempre es un valor que ha ocurrido de verdad. Null si no hay datos. */
export function percentile(values, p) {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  return v[Math.max(0, Math.ceil((p / 100) * v.length) - 1)];
}
/** Recorrido sin repetir lo que va seguido: «importe → nota → categoria». */
export const pathOf = (steps) => steps.map((s) => STEP[s.c] ?? s.c).filter((c, i, l) => c !== l[i - 1]);

const stepsOf = (r) => (typeof r.steps === 'string' ? JSON.parse(r.steps) : r.steps);
/** Pasos de un intento, para compararlos con el objetivo de tres: abrir, importe y categoría. Un importe de cuatro cifras son cuatro toques, pero un paso. */
export const stagesOf = (r) => pathOf(stepsOf(r)).length + (r.origin === 'directo' ? 0 : 1);

const share = (n, total) => (total ? Math.round((n * 1000) / total) / 10 : 0);
const group = (rows, key) => { const by = new Map(); for (const r of rows) { const k = key(r); by.set(k, [...(by.get(k) ?? []), r]); } return by; };
const speed = (rows) => { const ok = rows.filter((r) => r.result === 'saved'); return { n: rows.length, saved: ok.length, savedPct: share(ok.length, rows.length), median: percentile(ok.map((r) => r.ms), 50), p90: percentile(ok.map((r) => r.ms), 90), taps: percentile(ok.map((r) => r.taps), 50) }; };
const table = (rows, key) => [...group(rows, key)].map(([name, l]) => ({ name, ...speed(l) })).sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1));

/** Tiempos, toques y campos se miden en lo guardado; los abandonos, en lo que no llegó a guardarse. */
export function report(rows) {
  const list = rows.map((r) => ({ ...r, steps: stepsOf(r) })), saved = list.filter((r) => r.result === 'saved'), left = list.filter((r) => r.result === 'cancelled' || r.result === 'abandoned');
  const count = (l, f) => l.filter(f).length;
  return {
    ...speed(list), stages: percentile(saved.map(stagesOf), 50), people: new Set(list.map((r) => r.user_id)).size,
    results: ['saved', 'cancelled', 'abandoned', 'deleted'].map((name) => { const n = count(list, (r) => r.result === name); return { name, n, pct: share(n, list.length) }; }),
    after: ['undone', 'corrected'].map((name) => { const n = count(saved, (r) => r.after === name); return { name, n, pct: share(n, saved.length) }; }),
    devices: table(list, (r) => r.device), origins: table(list, (r) => r.origin), versions: table(list, (r) => r.version).sort((a, b) => (a.name < b.name ? 1 : -1)),
    paths: [...group(saved, (r) => pathOf(r.steps).join(' '))].map(([k, l]) => ({ path: k ? k.split(' ') : [], n: l.length, pct: share(l.length, saved.length), median: percentile(l.map((r) => r.ms), 50) })).sort((a, b) => b.n - a.n || a.path.length - b.path.length || (a.path.join() < b.path.join() ? -1 : 1)).slice(0, TOP),
    fields: FIELDS.map((name) => { const used = count(saved, (r) => r.steps.some((s) => s.c === name)), fixed = count(saved, (r) => r.mode === 'create' && r.steps.some((s) => s.c === name && s.a !== 'fill')); return { name, used, pct: share(used, saved.length), fixed }; }),
    exits: [...group(left, (r) => pathOf(r.steps).at(-1) ?? 'nada')].map(([name, l]) => ({ name, n: l.length, pct: share(l.length, left.length) })).sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1)),
  };
}
