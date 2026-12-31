/** La dirección del servidor propio, que en la APK se escribe a mano. */

/** Direcciones de casa o de Tailscale: solo ahí se admite ir sin cifrar. @param {string} host */
export function isPrivate(host) {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split('.').map(Number);
    return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b < 32) || (a === 100 && b >= 64 && b < 128);
  }
  return /^[a-z0-9-]+$/.test(host) || /\.(local|ts\.net)$/.test(host);
}

/**
 * Completa y comprueba la dirección. Sin `http` ni `https` delante, elige: cifrada salvo en casa. Lanza un error que se puede enseñar.
 * @param {string} text @returns {{ url: string, plain: boolean }} `plain`: va sin cifrar
 */
export function serverUrl(text) {
  const raw = text.trim(), typed = raw.includes('://'), bad = () => new Error('Esa dirección no es válida');
  if (!raw) throw new Error('Escribe la dirección del servidor');
  /** @type {URL} */
  let u;
  try { u = new URL(typed ? raw : `https://${raw}`); if (!typed && isPrivate(u.hostname) && (u.port || !u.hostname.endsWith('.ts.net'))) u = new URL(`http://${raw}`); } catch { throw bad(); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw bad();
  if (u.protocol === 'http:' && !isPrivate(u.hostname)) throw new Error('Fuera de tu red, la dirección tiene que empezar por https://');
  return { url: u.origin, plain: u.protocol === 'http:' };
}
