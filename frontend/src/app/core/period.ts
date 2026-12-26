import { computed, Injectable, signal } from '@angular/core';
import { today } from '@shared/src/dates.js';
import { periodName, periodOf, PERIODS, shiftPeriod, type PeriodKind } from '@shared/src/stats.js';

const KEY = 'ogaspendio.periodo';
/** Periodo que se está mirando. Lo comparten las pantallas y sobrevive a ir a apuntar y volver. */
@Injectable({ providedIn: 'root' })
export class Period {
  readonly kind = signal<PeriodKind>(PERIODS.find((k) => k === localStorage.getItem(KEY)) ?? 'mes');
  readonly date = signal(today()); readonly now = signal(today());
  readonly range = computed(() => periodOf(this.kind(), this.date())); readonly name = computed(() => periodName(this.kind(), this.date(), this.now()));
  readonly current = computed(() => { const { from, to } = this.range(); return from <= this.now() && this.now() <= to; });
  constructor() { // una aplicación instalada puede pasar días abierta
    document.addEventListener('visibilitychange', () => { const t = today(); if (!document.hidden && t !== this.now()) { const here = this.current(); this.now.set(t); if (here) this.date.set(t); } });
  }
  set(kind: PeriodKind) { if (this.current()) this.date.set(this.now()); this.kind.set(kind); localStorage.setItem(KEY, kind); }
  move(n: number) { this.date.set(shiftPeriod(this.kind(), this.date(), n)); if (this.current()) this.date.set(this.now()); }
  reset() { this.date.set(this.now()); }
}
