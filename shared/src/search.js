/** Búsqueda de movimientos: sin tildes ni mayúsculas, y todas las palabras deben aparecer. */
/** @param {string} s */
export const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
/**
 * Prepara una búsqueda. Un número busca también por importe: «12» encuentra 12,00 y 12,50; «12,5» encuentra 12,50.
 * @param {string} query @returns {((texts: (string | null | undefined)[], cents: number) => boolean) | null} null si no hay nada que buscar
 */
export function matcher(query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return (texts, cents) => {
    const text = plain(texts.filter(Boolean).join(' ')), amount = `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
    return words.every((w) => text.includes(w) || (/^\d+([.,]\d{0,2})?$/.test(w) && (w.search(/[.,]/) < 0 ? amount.split(',')[0] === w : amount.startsWith(w.replace('.', ',')))));
  };
}
