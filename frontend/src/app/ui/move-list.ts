import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { dayName } from '@shared/src/dates.js';
import { signed } from '@shared/src/format.js';
import { byDay, newest } from '@shared/src/stats.js';
import { Data, Movement } from '../core/data';
import { Period } from '../core/period';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { MoveRow } from './move-row';
import { SwipeRow } from './swipe-row';

const PAGE = 60;
/** Movimientos agrupados por día, con el total de cada uno. */
@Component({
  selector: 'move-list', imports: [MoveRow, SwipeRow], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (d of days(); track d.date) { <section class="panel"><h3><span>{{ name(d.date) }}</span><span class="num muted">{{ signed(d.net) }}</span></h3>@for (m of d.items; track m.id) { @if (picking()) { <move-row [m]="m" [picking]="true" [picked]="picked().has(m.id)" (pick)="toggled.emit(m.id)"/> } @else if (removable()) { <swipe-row (gone)="remove(m)"><move-row [m]="m"/></swipe-row> } @else { <move-row [m]="m"/> } }</section> }
    @if (list().length > shown()) { <button class="btn" type="button" (click)="shown.set(shown() + more)">Ver más</button> }`,
  styles: `:host{display:grid;gap:.8rem;align-content:start} .panel{gap:0;padding:.8rem 1.1rem .4rem} h3{display:flex;justify-content:space-between;font-size:.95rem;padding-bottom:.2rem}`,
})
export class MoveList {
  private readonly period = inject(Period); private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly undo = inject(Undo);
  /** Deslizar para borrar. `key`: al cambiar, la lista vuelve a empezar. */
  readonly removable = input(false); readonly key = input(''); readonly list = input.required<Movement[]>();
  /** Elegir varios: las líneas se marcan en vez de abrirse. */
  readonly picking = input(false); readonly picked = input<ReadonlySet<string>>(new Set()); readonly toggled = output<string>();
  readonly signed = signed; readonly more = PAGE;
  readonly shown = linkedSignal({ source: () => `${this.period.kind()}${this.period.range().from}${this.key()}`, computation: () => PAGE });
  /** El total del día siempre es el de verdad, aunque aún no se vean todos sus movimientos. */
  readonly days = computed(() => { const seen = new Set(newest(this.list()).slice(0, this.shown()).map((m) => m.id)); return byDay(this.list()).map((d) => ({ ...d, items: d.items.filter((m) => seen.has(m.id)) })).filter((d) => d.items.length); });
  async remove(m: Movement) { if (await this.toast.try(async () => { await this.data.run([{ do: 'delete', id: m.id }]); return true; })) this.undo.done('Borrado'); }
  name(d: string) { return dayName(d, this.period.now()); }
}
