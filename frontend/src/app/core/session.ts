import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ApiError, get, patch, post } from './api';

export interface User { id: string; username: string; displayName: string; role: 'admin' | 'user'; }
const KEY = 'ogaspendio.usuario';

@Injectable({ providedIn: 'root' })
export class Session {
  readonly user = signal<User | null>(null);
  readonly registrationOpen = signal(true);
  private loaded?: Promise<void>;

  /** Sin red se sigue con el último usuario que entró en este dispositivo: sus datos ya están aquí. */
  load() {
    return (this.loaded ??= get('/auth/session').then((s) => { this.registrationOpen.set(s.registrationOpen);
        // Si la sesión caducó pero este dispositivo tiene datos, se sigue apuntando: el aviso de sincronización pide volver a entrar.
        if (s.user) this.keep(s.user); else this.recall(); })
      .catch((e) => { this.loaded = undefined; if (!(e instanceof ApiError)) throw e; this.recall(); })); // sin red, o con el servidor caído
  }
  private recall() { try { this.user.set(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { this.user.set(null); } }
  private keep(u: User | null) { this.user.set(u); if (u) localStorage.setItem(KEY, JSON.stringify(u)); else localStorage.removeItem(KEY); }
  async login(username: string, password: string) { this.keep((await post('/auth/login', { username, password })).user); }
  async register(b: { username: string; displayName: string; password: string }) { this.keep((await post('/auth/register', b)).user); }
  async update(b: object) { this.keep((await patch('/auth/me', b)).user); }
  async logout() { await post('/auth/logout'); this.keep(null); }
}

export const authGuard: CanActivateFn = async (_r, state) => {
  const s = inject(Session), router = inject(Router);
  await s.load().catch(() => {});
  return s.user() ? true : router.createUrlTree(['/entrar'], { queryParams: state.url === '/' ? {} : { volver: state.url } });
};
export const adminGuard: CanActivateFn = () => inject(Session).user()?.role === 'admin' || inject(Router).createUrlTree(['/']);
