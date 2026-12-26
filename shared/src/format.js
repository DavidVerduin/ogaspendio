const EUR = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: true, minimumFractionDigits: 2 });
/** @param {number} cents */
export const euros = (cents) => EUR.format(cents / 100).replace(/\u00a0/g, '\u202f');
/** Con signo siempre visible: «+12,00 €», «−3,50 €». @param {number} cents */
export const signed = (cents) => (cents > 0 ? '+' : cents < 0 ? '−' : '') + euros(Math.abs(cents));

/** Tinta que mejor se lee sobre un color. @param {string} hex */
export function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#14201b' : '#ffffff';
}
