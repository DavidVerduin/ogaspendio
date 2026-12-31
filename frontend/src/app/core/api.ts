import { CapacitorHttp } from '@capacitor/core';
import { native } from './native';

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

/** A qué servidor habla la aplicación de Android y con qué llave. En la web, el servidor es el suyo y la llave es una cookie que aquí no se ve. */
export interface Access { server: string; key: string }
const KEY = 'ogaspendio.acceso';
let access: Access | null = null;
if (native) try { access = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* como si fuera nueva */ }
export const accessOf = () => access;
export function keepAccess(a: Access) { access = a; localStorage.setItem(KEY, JSON.stringify(a)); }

/** Petición al servidor. Solo falla si no se llega a él. La aplicación la hace desde Android: la interfaz no puede llamar a otras direcciones. */
export async function request(method: string, url: string, body?: unknown, { to = access, wait = 60_000 }: { to?: Access | null; wait?: number } = {}): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(to?.key ? { authorization: `Bearer ${to.key}` } : {}) };
  try {
    if (native) { if (!to) throw 0; const r = await CapacitorHttp.request({ url: `${to.server}/api${url}`, method, headers, data: body, connectTimeout: 10_000, readTimeout: wait, disableRedirects: true }); return { status: r.status, body: r.data }; }
    const r = await fetch('/api' + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(wait) });
    return { status: r.status, body: await r.json().catch(() => null) }; // siempre se lee la respuesta: si no, el navegador deja la conexión abierta
  } catch { throw new ApiError(0, 'Sin conexión con el servidor'); }
}
export async function api<T = any>(method: string, url: string, body?: unknown, to?: Access): Promise<T> {
  const r = await request(method, url, body, { to });
  if (r.status < 200 || r.status > 299) throw new ApiError(r.status, r.body?.error || `Error ${r.status}`);
  return (r.body ?? {}) as T;
}
export const get = <T = any>(u: string) => api<T>('GET', u);
export const post = <T = any>(u: string, b: unknown = {}, to?: Access) => api<T>('POST', u, b, to);
export const patch = <T = any>(u: string, b: unknown) => api<T>('PATCH', u, b);
export const del = <T = any>(u: string) => api<T>('DELETE', u);
