import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { slices } from '@shared/src/stats.js';

export interface Part { id: string; name: string; color: string; amount: number; }
const R = 42, LEN = 2 * Math.PI * R, GAP = 1.1;

/** Dónut del periodo. Es un resumen visual: los mismos datos están en la lista de al lado. Al señalar una porción se destaca y el centro cambia. */
@Component({
  selector: 'ui-donut', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 100 100" role="img" [attr.aria-label]="label()"><circle class="track" cx="50" cy="50" [attr.r]="r"/>
      @for (a of arcs(); track a.id) { <circle class="arc" cx="50" cy="50" [attr.r]="r" [attr.stroke]="a.color" [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.offset" [class.dim]="active() && active() !== a.id" (pointerenter)="active.set(a.id)" (pointerleave)="active.set(null)" (click)="active.set(a.id)"/> }</svg><div class="mid"><ng-content/></div>`,
  styles: `:host{position:relative;display:block;width:min(100%,260px);aspect-ratio:1;margin:auto} svg{width:100%;height:100%;transform:rotate(-90deg)} circle{fill:none;stroke-width:12;pointer-events:none} .track{stroke:var(--raised)} .arc{pointer-events:stroke;transition:opacity .15s} .dim{opacity:.3}
    .mid{position:absolute;inset:20%;display:grid;align-content:center;justify-items:center;text-align:center;pointer-events:none}`,
})
export class Donut {
  readonly parts = input.required<Part[]>(); readonly label = input(''); readonly active = model<string | null>(null); readonly r = R;
  readonly arcs = computed(() => { const l = slices(this.parts()); return l.map((s) => { const gap = l.length > 1 ? GAP : 0, size = Math.max(.6, s.size * LEN - gap); return { id: s.item?.id ?? '$resto', color: s.item?.color ?? 'var(--muted)', dash: `${size} ${LEN - size}`, offset: -(s.start * LEN + gap / 2) }; }); });
}
