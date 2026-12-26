/** CSV: leer con cualquier separador y comillas, y escribir de forma que una hoja de cálculo lo abra bien. */

/** Separador más frecuente en la primera línea, sin contar lo que va entre comillas. @param {string} text */
export function separatorOf(text) {
  const head = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '');
  return [',', ';', '\t', '|'].map((s) => ({ s, n: head.split(s).length })).sort((a, b) => b.n - a.n)[0].s;
}
/** @param {string} text @param {string} [sep] @returns {string[][]} filas, sin las vacías */
export function parseCsv(text, sep) {
  const s = text.replace(/^\uFEFF/, ''), d = sep ?? separatorOf(s);
  /** @type {string[][]} */
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === d) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  row.push(cell); rows.push(row);
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}
/** Un texto que empieza como una fórmula se ejecutaría al abrirlo en una hoja de cálculo: se le pone delante un apóstrofo. @param {string} v */
export const safeText = (v) => (/^[=+\-@\t']/.test(v) ? `'${v}` : v);
/** Quita el apóstrofo que puso `safeText`. @param {string} v */
export const plainText = (v) => (/^'[=+\-@\t']/.test(v) ? v.slice(1) : v);
/** @param {(string | number)[][]} rows */
export const toCsv = (rows) => '\uFEFF' + rows.map((r) => r.map((v) => (/[";\r\n]|^\s|\s$/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : v)).join(';')).join('\r\n') + '\r\n';
