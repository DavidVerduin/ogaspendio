import { inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

const HOUR = 3600_000;
/** Pantallas donde no hay nada a medio escribir. */
const IDLE = /^\/(movimientos|historico|estadisticas|ajustes)?([?#]|$)/;
/** Instalación y versiones nuevas. Nunca recarga por su cuenta: podría ser a mitad de un apunte. */
@Injectable({ providedIn: 'root' })
export class Pwa {
  private readonly router = inject(Router); private accepted = false; private stale = false;
  readonly waiting = signal<ServiceWorker | null>(null);
  /** El navegador ofrece instalarla (Chrome y Edge). */
  readonly prompt = signal<any>(null);
  readonly installed = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
  readonly ios = /iPhone|iPad/.test(navigator.userAgent); readonly secure = isSecureContext;
  constructor() {
    this.router.events.subscribe((e) => { if (e instanceof NavigationEnd) this.reload(); });
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.prompt.set(e); }); addEventListener('appinstalled', () => this.prompt.set(null));
  }
  async start() {
    if (!('serviceWorker' in navigator)) return;
    try {
      let had = Boolean(navigator.serviceWorker.controller); const r = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      navigator.serviceWorker.addEventListener('controllerchange', () => { this.stale = had; had = true; this.reload(); });
      const look = () => { if (r.waiting && navigator.serviceWorker.controller) this.waiting.set(r.waiting); };
      look(); r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', look));
      let last = Date.now(); const check = () => { if (Date.now() - last > HOUR) { last = Date.now(); r.update().catch(() => {}); } };
      setInterval(check, HOUR); document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    } catch { /* sin service worker la aplicación funciona igual, pero no se abre sin red */ }
  }
  update() { this.accepted = true; this.waiting()?.postMessage('activar'); }
  /** La versión nueva entra en todas las pestañas a la vez: la que aceptó cambia ya, y otra que esté a medias espera a terminar. */
  private reload() { if (this.stale && (this.accepted || IDLE.test(this.router.url))) { this.stale = false; location.reload(); } }
  async install() { const p = this.prompt(); this.prompt.set(null); await p?.prompt(); }
}
