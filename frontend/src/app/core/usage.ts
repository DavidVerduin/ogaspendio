import { inject, Injectable } from '@angular/core';
import { createUsageQueue } from '@shared/client/usage-queue.js';
import { today } from '@shared/src/dates.js';
import { createAttempt } from '@shared/src/usage.js';
import { request } from './api';
import { Data } from './data';
import { Session } from './session';
import { Trail } from './trail';

declare const APP_VERSION: string | undefined;
/** Fecha en que se construyó la aplicación: sirve para comparar antes y después de un cambio. */
export const VERSION = typeof APP_VERSION === 'string' ? APP_VERSION : 'desarrollo';
/** Margen para dar por hecho que deshacer o corregir se debe a un error al apuntar. */
const SOON_MS = 10 * 60_000;
type Recorder = ReturnType<typeof createAttempt>;
const randomId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Medición de uso: cuánto se tarda y por dónde se pasa al apuntar. Solo controles y tiempos, nunca contenido.
 * Nada de lo que hace puede fallar hacia fuera ni hacer esperar a quien apunta.
 */
@Injectable({ providedIn: 'root' })
export class Usage {
  private readonly data = inject(Data); private readonly session = inject(Session); private readonly trail = inject(Trail);
  private readonly queue = createUsageQueue({ storage: localStorage, prefix: `ogaspendio.uso.${this.session.user()!.id}`, send: (items) => this.send(items) });
  private current: Recorder | null = null; private currentId = '';
  private saved: { id: string; group: string | null; movement: string; at: number }[] = [];
  readonly on = () => (this.data.prefs() as { usage?: boolean }).usage !== false;

  constructor() {
    const hidden = () => { if (!this.current) return; if (document.hidden) { this.current.pause(); this.queue.keep(this.current.end('abandoned')); } else this.current.resume(); };
    document.addEventListener('visibilitychange', hidden); addEventListener('online', () => void this.queue.flush());
    if (this.on()) { this.queue.collect(); void this.queue.flush(); }
  }
  /** Empieza un intento al abrir la pantalla. */
  start(mode: 'create' | 'edit', type: string) {
    if (!this.on()) { this.current = null; return; }
    const { from, shortcut } = this.trail, origin = shortcut ? 'atajo' : from === null ? 'directo' : from === '/' ? 'inicio' : from === '/movimientos' ? 'lista' : 'otra';
    const device = !matchMedia('(pointer: coarse)').matches ? 'ordenador' : Math.min(screen.width, screen.height) < 600 ? 'movil' : 'tableta';
    this.currentId = randomId();
    this.current = createAttempt({ id: this.currentId, day: today(), mode, type, origin, device, online: navigator.onLine, version: VERSION }, () => performance.now());
    this.queue.keep(this.current.end('abandoned'));
  }
  /** Lo que se haga desde ahora no es apuntar de verdad: es el tutorial. */
  drop() { if (this.current) this.queue.forget(this.currentId); this.current = null; }
  tap(control: string) { this.current?.tap(control); }
  field(control: string, empty = false) { this.current?.field(control, empty); }
  type(t: string) { this.current?.tap('tipo'); this.current?.setType(t); }
  /** Termina el intento. Con `movement` se podrá anotar si después se deshizo o se corrigió. */
  end(result: 'saved' | 'cancelled' | 'deleted', movement?: string, group: string | null = null) {
    const c = this.current; this.current = null;
    if (c) this.queue.push(c.end(result));
    if (movement && result !== 'cancelled') {
      const before = this.saved.find((x) => x.movement === movement && Date.now() - x.at < SOON_MS);
      if (before) this.after(before.id, 'corrected');
      this.saved = this.saved.filter((x) => x.movement !== movement);
      if (c && result === 'saved') this.saved = [...this.saved.slice(-20), { id: this.currentId, group, movement, at: Date.now() }];
    }
    void this.queue.flush();
  }
  /** Se ha deshecho un grupo de cambios. */
  undone(group: string | null | undefined) {
    const x = this.saved.find((s) => s.group === group && Date.now() - s.at < SOON_MS); if (!x) return;
    this.saved = this.saved.filter((s) => s !== x); this.after(x.id, 'undone'); void this.queue.flush();
  }
  private after(id: string, after: string) { if (this.on()) this.queue.push({ id, after }); }
  /** Al desactivarla se borra también lo que quedara por enviar. */
  async set(on: boolean) { if (!on) { this.queue.clear(); this.current = null; } await this.data.setPrefs({ usage: on }); }
  private async send(items: unknown[]) {
    if (!this.on()) { this.queue.clear(); return false; }
    const { status } = await request('POST', '/usage', { items }, { wait: 20_000 });
    return status === 200 || status === 400; // 400: no lo admitirá nunca, no tiene sentido insistir
  }
}
