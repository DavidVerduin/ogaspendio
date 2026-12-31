import { computed, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { get } from './api';
import { native, Version } from './native';

const HOUR = 3600_000, LATER = 'ogaspendio.version.luego';
/** Pantallas donde no hay nada a medio escribir. */
const IDLE = /^\/(movimientos|historico|estadisticas|ajustes)?([?#]|$)/;
/** Instalación y versiones nuevas. Nunca recarga por su cuenta: podría ser a mitad de un apunte. */
@Injectable({ providedIn: 'root' })
export class Pwa {
  private readonly router = inject(Router); private accepted = false; private stale = false;
  readonly waiting = signal<ServiceWorker | null>(null);
  /** La aplicación de Android: la versión instalada y la última que anuncia el servidor. Cero si no se sabe. */
  readonly code = signal(0); private readonly latest = signal(0); private readonly later = signal(Number(localStorage.getItem(LATER)) || 0);
  readonly apk = computed(() => (this.code() && this.latest() > this.code() && this.latest() > this.later() ? this.latest() : 0));
  /** El navegador ofrece instalarla (Chrome y Edge). */
  readonly prompt = signal<any>(null);
  readonly installed = native || matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
  readonly ios = /iPhone|iPad/.test(navigator.userAgent); readonly secure = isSecureContext;
  constructor() {
    this.router.events.subscribe((e) => { if (e instanceof NavigationEnd) this.reload(); });
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.prompt.set(e); }); addEventListener('appinstalled', () => this.prompt.set(null));
  }
  async start() {
    if (native) return this.watch();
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
  /** La aplicación pregunta a su servidor si hay otra versión, como mucho una vez cada hora. Sin red, otra vez será. */
  private async watch() {
    this.code.set((await Version.get()).code); let last = 0;
    const ask = async () => { if (document.hidden || Date.now() - last < HOUR) return; last = Date.now(); try { this.latest.set(Number((await get('/version')).apk) || 0); } catch { last = 0; } };
    document.addEventListener('visibilitychange', () => void ask()); this.router.events.subscribe((e) => { if (e instanceof NavigationEnd) void ask(); }); await ask();
  }
  /** «Ahora no» vale solo para esa versión. */
  skip() { this.later.set(this.latest()); localStorage.setItem(LATER, String(this.latest())); }
  update() { this.accepted = true; this.waiting()?.postMessage('activar'); }
  /** La versión nueva entra en todas las pestañas a la vez: la que aceptó cambia ya, y otra que esté a medias espera a terminar. */
  private reload() { if (this.stale && (this.accepted || IDLE.test(this.router.url))) { this.stale = false; location.reload(); } }
  async install() { const p = this.prompt(); this.prompt.set(null); await p?.prompt(); }
}
