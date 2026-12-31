import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Data } from '../core/data';
import { Toast } from '../core/toast';
import { IDS, PLACES, Step, TourId, TOURS } from './steps';

const shown = (s: string) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length);

/** Qué tutorial está en marcha. Lo ya visto se guarda en la cuenta, para no repetirlo en otro dispositivo. */
@Injectable({ providedIn: 'root' })
export class Tour {
  private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly router = inject(Router);
  readonly id = signal<TourId | null>(null); readonly steps = signal<Step[]>([]); readonly i = signal(0);
  private readonly here = signal<TourId | null>(null); private again: TourId | null = null; private busy = false; private readonly answered = new Set<TourId>();
  /** El de la pantalla abierta, si toca ofrecerlo. Se decide con los datos al día: antes no se sabe si ya se vio en otro dispositivo. */
  private readonly fresh = computed(() => { const id = this.here(), d = this.data; return id && d.ready() && d.state() === 'ok' && !(d.prefs().tours ?? []).includes(id) ? id : null; });
  constructor() {
    const touched = () => { this.busy = true; }; for (const e of ['pointerdown', 'keydown']) addEventListener(e, touched, { capture: true, passive: true });
    // Espera a que la pantalla esté montada, y no interrumpe a quien ya ha empezado a hacer algo: se ofrecerá la próxima vez.
    effect((clean) => { const id = this.fresh(); if (!id) return; const t = setTimeout(() => { if (!this.busy && !this.id() && !this.answered.has(id) && !document.querySelector('dialog[open]')) this.open(id, 0); }, 500); clean(() => clearTimeout(t)); });
  }
  /** Lo llama cada pantalla al abrirse. */
  at(id: TourId, ref: DestroyRef) {
    this.here.set(id); this.busy = false; ref.onDestroy(() => { if (untracked(this.here) === id) this.here.set(null); if (untracked(this.id) === id) this.id.set(null); }); // sin contestar, se volverá a ofrecer
    if (this.again === id) setTimeout(() => { if (this.here() === id) this.open(id, 1); }, 500); this.again = null;
  }
  /** Lo ha pedido la persona: sin pregunta previa. */
  repeat(id: TourId) { if (this.here() === id) this.open(id, 1); else { this.again = id; void this.router.navigateByUrl(PLACES[id].url); } }
  private open(id: TourId, i: number) { this.steps.set(TOURS[id].filter((s) => (!s.at || shown(s.at)) && (s.when?.() ?? true))); this.i.set(i); this.id.set(id); if (i) this.seen([id]); }
  begin() { this.seen([this.id()!]); this.i.set(1); }
  close(all = false) { const id = this.id(); this.id.set(null); if (id) this.seen(all ? IDS : [id]); }
  private seen(ids: TourId[]) {
    ids.forEach((x) => this.answered.add(x)); const old = this.data.prefs().tours ?? [], tours = [...new Set([...old, ...ids])];
    if (tours.length > old.length) void this.toast.try(() => this.data.toursSeen(tours));
  }
}
