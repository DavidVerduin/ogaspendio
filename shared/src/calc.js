/** Calculadora del teclado de importes. El estado es solo el texto que se ve, p. ej. «12,50+3». Todo se calcula en céntimos. */
import { MAX_AMOUNT } from './schema.js';

export const OPERATORS = ['+', '−', '×', '÷'];
/** @param {string} c */
const isOp = (c) => OPERATORS.includes(c);
/** @param {string} e */
const lastNumber = (e) => e.slice(Math.max(...OPERATORS.map((o) => e.lastIndexOf(o))) + 1);

/** Pulsa una tecla. Lo que no tiene sentido (dos comas, tres decimales) se ignora. @param {string} expr @param {string} key cifra, «,», operador, «borrar» o «vaciar» */
export function press(expr, key) {
  if (key === 'vaciar') return '';
  if (key === 'borrar') return expr.slice(0, -1);
  const n = lastNumber(expr);
  if (isOp(key)) return expr === '' ? '' : (isOp(expr.at(-1) ?? '') ? expr.slice(0, -1) : expr.replace(/,$/, '')) + key;
  if (key === ',') return n.includes(',') ? expr : expr + (n === '' ? '0,' : ',');
  if (!/^\d$/.test(key)) return expr;
  if (n === '0') return expr.slice(0, -1) + key;
  const [whole, dec] = n.split(',');
  return (dec === undefined ? whole.length >= 9 : dec.length >= 2) ? expr : expr + key;
}

/** Resultado en céntimos, redondeado. Un operador al final se ignora. null si no es un importe válido (dividir por cero, negativo, enorme). @param {string} expr @returns {number | null} */
export function evaluate(expr) {
  const tokens = expr.replace(/[+−×÷,]+$/, '').split(/([+−×÷])/);
  if (tokens[0] === '') return 0;
  const cents = (/** @type {string} */ t) => { const [w, d = ''] = t.split(','); return Number(w) * 100 + Number(d.padEnd(2, '0')); };
  let total = 0, term = cents(tokens[0]), sign = 1;
  for (let i = 1; i < tokens.length; i += 2) {
    const v = cents(tokens[i + 1]);
    if (tokens[i] === '×') term = (term * v) / 100;
    else if (tokens[i] === '÷') { if (!v) return null; term = (term * 100) / v; }
    else { total += sign * term; term = v; sign = tokens[i] === '+' ? 1 : -1; }
  }
  const r = Math.round(total + sign * term);
  return r >= 0 && r <= MAX_AMOUNT ? r : null;
}
/** @param {string} expr */
export const hasOperation = (expr) => OPERATORS.some((o) => expr.includes(o));
/** Texto editable de un importe guardado. @param {number} cents */
export const toExpr = (cents) => { const d = String(cents % 100).padStart(2, '0'); return `${Math.floor(cents / 100)}${d === '00' ? '' : ',' + d}`; };
