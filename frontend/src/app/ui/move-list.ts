import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { dayName } from '@shared/src/dates.js';
import { signed } from '@shared/src/format.js';
import { byDay, newest } from '@shared/src/stats.js';
import { Movement } from '../core/data';
import { Period } from '../core/period';
import { MoveRow } from './move-row';

const PAGE = 60;
/** Movimientos agrupados por día, con el total de cada uno. */
@Component({
  selector: 'move-list', imports: [MoveRow], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (d of days(); track d.date) { <section class="panel"><h3><span>{{ name(d.date) }}</span><span class="num muted">{{ signed(d.net) }}</span></h3>@for (m of d.items; track m.id) { <move-row [m]="m"/> }</section> }
    @if (list().length > shown()) { <button class="btn" type="button" (click)="shown.set(shown() + more)">Ver más</button> }`,
  styles: `:host{display:grid;gap:.8rem;align-content:start} .panel{gap:0;padding:.8rem 1.1rem .4rem} h3{display:flex;justify-content:space-between;font-size:.95rem;padding-bottom:.2rem}`,
})
export class MoveList {
  private readonly period = inject(Period); readonly list = input.required<Movement[]>(); readonly signed = signed; readonly more = PAGE;
  readonly shown = linkedSignal({ source: () => `${this.period.kind()}${this.period.range().from}`, computation: () => PAGE });
  /** El total del día siempre es el de verdad, aunque aún no se vean todos sus movimientos. */
  readonly days = computed(() => { const seen = new Set(newest(this.list()).slice(0, this.shown()).map((m) => m.id)); return byDay(this.list()).map((d) => ({ ...d, items: d.items.filter((m) => seen.has(m.id)) })).filter((d) => d.items.length); });
  name(d: string) { return dayName(d, this.period.now()); }
}
