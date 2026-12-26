import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { format } from '@shared/src/dates.js';
import { euros } from '@shared/src/format.js';
import { niceMax } from '@shared/src/trends.js';

/** Barras por mes, de una sola serie. Cada barra es un botón: al tocarla o señalarla se ve su valor arriba. */
@Component({
  selector: 'month-bars', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="plot"><div class="grid" aria-hidden="true">@for (t of ticks(); track t.at) { <span [style.bottom.%]="t.at"><small>{{ t.text }}</small></span> }</div>
      <div class="bars" role="group" [attr.aria-label]="label()">@for (b of bars(); track b.from) { <button type="button" [attr.aria-pressed]="b.from === month()" [attr.aria-label]="b.full + ': ' + euros(b.amount)" (click)="month.set(b.from)" (pointerenter)="hover.set(b.from)" (pointerleave)="hover.set(null)" (focus)="hover.set(b.from)" (blur)="hover.set(null)"><i [style.height.%]="b.h"></i></button> }</div></div>
    <div class="x" aria-hidden="true">@for (b of bars(); track b.from) { <small [class.on]="b.from === month()">{{ b.short }}</small> }</div>`,
  styles: `:host{display:grid;gap:.3rem} .plot{position:relative;height:190px;margin-top:.6rem} .grid span{position:absolute;left:0;right:0;border-top:1px solid color-mix(in srgb,var(--line) 70%,transparent)} .grid small{position:absolute;right:0;bottom:1px;color:var(--muted);font-size:.72rem;background:var(--surface);padding-left:.3rem}
    .bars,.x{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);margin-right:2.1rem} .bars{position:absolute;inset:0} .bars button{border:0;background:none;padding:0 1px;min-width:0;height:100%;display:flex;align-items:flex-end;justify-content:center;border-radius:6px} .bars i{display:block;width:min(100%,22px);background:color-mix(in srgb,var(--accent) 60%,var(--surface));border-radius:4px 4px 0 0} .bars button:hover i{background:color-mix(in srgb,var(--accent) 80%,var(--surface))} .bars [aria-pressed=true] i{background:var(--accent)}
    .x small{text-align:center;color:var(--muted);font-size:.75rem} .x .on{color:var(--text);font-weight:700}`,
})
export class MonthBars {
  readonly months = input.required<{ from: string; amount: number }[]>(); readonly label = input(''); readonly month = model.required<string>(); readonly hover = model<string | null>(null); readonly euros = euros;
  private readonly max = computed(() => niceMax(Math.max(0, ...this.months().map((m) => m.amount))));
  readonly ticks = computed(() => [0, .5, 1].map((k) => ({ at: k * 100, text: `${((this.max() * k) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' as any, notation: this.max() >= 1e6 ? 'compact' : 'standard' })}` })));
  /** Un valor pequeño se ve: 1 % como mínimo. Cero no pinta nada. */
  readonly bars = computed(() => this.months().map((m) => ({ ...m, h: m.amount ? Math.max(1, (m.amount * 100) / this.max()) : 0, short: format(m.from, { month: 'narrow' }), full: format(m.from, { month: 'long', year: 'numeric' }) })));
}
