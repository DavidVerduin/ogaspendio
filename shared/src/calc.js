/** Teclado de importes. El estado es solo el texto que se ve, p. ej. «12,50». Todo se calcula en céntimos. */

/** Pulsa una tecla. Lo que no tiene sentido (dos comas, tres decimales, más de nueve cifras) se ignora. @param {string} expr @param {string} key cifra, «,», «borrar» o «vaciar» */
export function press(expr, key) {
  if (key === 'vaciar') return '';
  if (key === 'borrar') return expr.slice(0, -1);
  if (key === ',') return expr.includes(',') ? expr : `${expr || '0'},`;
  if (!/^\d$/.test(key)) return expr;
  if (expr === '0') return key;
  const [whole, dec] = expr.split(',');
  return (dec === undefined ? whole.length >= 9 : dec.length >= 2) ? expr : expr + key;
}
/** Lo escrito, en céntimos. @param {string} expr */
export const evaluate = (expr) => { const [w, d = ''] = expr.split(','); return Number(w) * 100 + Number(d.padEnd(2, '0')); };
/** Texto editable de un importe guardado. @param {number} cents */
export const toExpr = (cents) => { const d = String(cents % 100).padStart(2, '0'); return `${Math.floor(cents / 100)}${d === '00' ? '' : ',' + d}`; };
