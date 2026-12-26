import { Injectable, signal } from '@angular/core';

const HOUR = 3600_000;
/** Instalación y versiones nuevas. Nunca recarga por su cuenta: podría ser a mitad de un apunte. */
@Injectable({ providedIn: 'root' })
export class Pwa {
  readonly waiting = signal<ServiceWorker | null>(null);
  /** El navegador ofrece instalarla (Chrome y Edge). */
  readonly prompt = signal<any>(null);
  readonly installed = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
  readonly ios = /iPhone|iPad/.test(navigator.userAgent); readonly secure = isSecureContext;
  constructor() {
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.prompt.set(e); }); addEventListener('appinstalled', () => this.prompt.set(null));
  }
  async start() {
    if (!('serviceWorker' in navigator)) return;
    try {
      const had = Boolean(navigator.serviceWorker.controller), r = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      let reloaded = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
      const look = () => { if (r.waiting && navigator.serviceWorker.controller) this.waiting.set(r.waiting); };
      look(); r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', look));
      let last = Date.now(); const check = () => { if (Date.now() - last > HOUR) { last = Date.now(); r.update().catch(() => {}); } };
      setInterval(check, HOUR); document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    } catch { /* sin service worker la aplicación funciona igual, pero no se abre sin red */ }
  }
  update() { this.waiting()?.postMessage('activar'); }
  async install() { const p = this.prompt(); this.prompt.set(null); await p?.prompt(); }
}
