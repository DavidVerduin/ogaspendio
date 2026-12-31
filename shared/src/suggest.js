/** Etiquetar deprisa: qué falta por etiquetar, junto lo que se parece, y qué tags suele llevar. */
import { plain } from './search.js';
import { newest, tagsOf } from './stats.js';

/** @typedef {import('./stats.js').Move & { id: string, note?: string | null }} Noted */
/** @typedef {{ key: string, type: string, note: string, moves: Noted[], amount: number }} Pile */

/** Palabras de una nota, sin tildes, números ni signos: «MERCADONA 0412» y «Mercadona 0398» son lo mismo. @param {string | null | undefined} note */
export const wordsOf = (note) => plain(note ?? '').split(/[^\p{L}]+/u).filter((w) => w.length > 2);

/**
 * Junta los movimientos con la misma nota, de más reciente a más antiguo. Los que no tienen nota van uno a uno: nada dice que se parezcan.
 * @param {Noted[]} moves @param {Set<string>} [apart] grupos que se quieren ver uno a uno @returns {Pile[]}
 */
export function pilesOf(moves, apart = new Set()) {
  /** @type {Map<string, Pile>} */
  const by = new Map();
  for (const m of newest(moves)) {
    const words = wordsOf(m.note).join(' '), group = `${m.type}|${words}`, key = !words || apart.has(group) ? m.id : group, p = by.get(key) ?? { key, type: m.type, note: m.note ?? '', moves: [], amount: 0 };
    p.moves.push(m); p.amount += m.amount; by.set(key, p);
  }
  return [...by.values()];
}

/**
 * Aprende de lo ya etiquetado. La función que devuelve ordena los tags para una nota: primero los que llevó esa misma nota,
 * luego los de notas con palabras en común (cuentan más las que siempre van con el mismo tag) y, a falta de pistas, los más usados.
 * @param {Noted[]} moves @returns {(type: string, note: string | null | undefined, max?: number) => string[]}
 */
export function createSuggester(moves) {
  /** @typedef {{ total: number, tags: Map<string, number> }} Seen */
  /** @type {Map<string, Seen>} */
  const seen = new Map();
  const add = (/** @type {string} */ k, /** @type {string[]} */ tags) => { const s = seen.get(k) ?? { total: 0, tags: new Map() }; s.total++; for (const t of tags) s.tags.set(t, (s.tags.get(t) ?? 0) + 1); seen.set(k, s); };
  const keys = (/** @type {string} */ type, /** @type {string | null | undefined} */ note) => { const w = [...new Set(wordsOf(note))]; return { all: `${type}|`, whole: w.length ? `${type}=${wordsOf(note).join(' ')}` : '', words: w.map((x) => `${type}|${x}`) }; };
  for (const m of moves) if (tagsOf(m).length) { const k = keys(m.type, m.note); for (const x of [k.all, k.whole, ...k.words]) if (x) add(x, tagsOf(m)); }
  return (type, note, max = 4) => {
    const k = keys(type, note);
    /** @type {Map<string, number>} */
    const score = new Map();
    const count = (/** @type {string} */ key, /** @type {number} */ weight) => { const s = seen.get(key); if (s) for (const [t, n] of s.tags) score.set(t, (score.get(t) ?? 0) + (weight * n) / s.total); };
    count(k.all, 1); count(k.whole, 1000); for (const w of k.words) count(w, 10);
    return [...score].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, max).map(([t]) => t);
  };
}
/** Tags que comparten varios movimientos: en todos, en alguno o en ninguno. @param {Noted[]} moves @param {string} tag @returns {'all' | 'some' | 'none'} */
export function shareOf(moves, tag) { const n = moves.filter((m) => tagsOf(m).includes(tag)).length; return n === 0 ? 'none' : n === moves.length ? 'all' : 'some'; }
/** Cambios para poner y quitar tags a varios de una vez. Lo que ya está como se pide no cambia. @param {Noted[]} moves @param {string[]} add @param {string[]} remove @returns {import('../client/engine.js').Change[]} */
export const retag = (moves, add, remove) => moves.flatMap((m) => {
  const old = tagsOf(m), tags = [...old.filter((t) => !remove.includes(t)), ...add.filter((t) => !old.includes(t))];
  return tags.join() === old.join() ? [] : [{ do: /** @type {const} */ ('edit'), id: m.id, changes: { tags } }];
});
