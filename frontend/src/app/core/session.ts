import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { serverUrl } from '@shared/src/server.js';
import { Access, accessOf, ApiError, get, keepAccess, patch, post } from './api';
import { deviceName, native } from './native';

export interface User { id: string; username: string; displayName: string; role: 'admin' | 'user'; }
const KEY = 'ogaspendio.usuario';

@Injectable({ providedIn: 'root' })
export class Session {
  readonly user = signal<User | null>(null);
  readonly registrationOpen = signal(true);
  private loaded?: Promise<void>;

  /** Sin red se sigue con el último usuario que entró en este dispositivo: sus datos ya están aquí. */
  load() {
    if (native && !accessOf()?.key) { this.recall(); return Promise.resolve(); } // aún no se ha entrado: no hay a quién preguntar
    return (this.loaded ??= get('/auth/session').then((s) => { this.registrationOpen.set(s.registrationOpen);
        // Si la sesión caducó pero este dispositivo tiene datos, se sigue apuntando: el aviso de sincronización pide volver a entrar.
        if (s.user) this.keep(s.user); else this.recall(); })
      .catch((e) => { this.loaded = undefined; if (!(e instanceof ApiError)) throw e; this.recall(); })); // sin red, o con el servidor caído
  }
  private recall() { try { this.user.set(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { this.user.set(null); } }
  private keep(u: User | null) { this.user.set(u); if (u) localStorage.setItem(KEY, JSON.stringify(u)); else localStorage.removeItem(KEY); }
  /** Entra o crea la cuenta. `server`: la dirección escrita en la aplicación de Android; en la web no hace falta. */
  private async join(how: 'login' | 'register', b: object, server: string) {
    const to: Access | undefined = native ? { server: serverUrl(server).url, key: '' } : undefined, r = await post(`/auth/${how}`, { ...b, app: native, label: deviceName() }, to);
    if (!r?.user?.id || (to && !r.key)) throw new ApiError(502, 'Ahí no contesta Ogaspendio. Revisa la dirección');
    if (to) keepAccess({ ...to, key: r.key }); this.keep(r.user);
  }
  login(username: string, password: string, server = '') { return this.join('login', { username, password }, server); }
  register(b: { username: string; displayName: string; password: string }, server = '') { return this.join('register', b, server); }
  /** Al cambiar la contraseña, la aplicación de Android recibe otra llave. */
  async update(b: object) { const r = await patch('/auth/me', b); if (r.key) keepAccess({ ...accessOf()!, key: r.key }); this.keep(r.user); }
  async logout() { await post('/auth/logout'); if (native) keepAccess({ ...accessOf()!, key: '' }); this.keep(null); }
}

export const authGuard: CanActivateFn = async (_r, state) => {
  const s = inject(Session), router = inject(Router);
  await s.load().catch(() => {});
  return s.user() ? true : router.createUrlTree(['/entrar'], { queryParams: state.url === '/' ? {} : { volver: state.url } });
};
export const adminGuard: CanActivateFn = () => inject(Session).user()?.role === 'admin' || inject(Router).createUrlTree(['/']);
