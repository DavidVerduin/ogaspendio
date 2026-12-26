import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { progress } from '@shared/src/budget.js';
import { euros } from '@shared/src/format.js';
import { Icon } from './icon';

/** Cuánto se lleva del presupuesto. El estado se dice con texto e icono, no solo con el color. */
@Component({
  selector: 'budget-bar', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="track" aria-hidden="true"><i [class]="b().state" [style.width.%]="b().share * 100"></i></span><small [class]="b().state">@if (b().state !== 'ok') { <ui-icon name="alert"/> }{{ b().left < 0 ? 'Te pasas ' + euros(-b().left) : 'Quedan ' + euros(b().left) }} de {{ euros(b().limit) }}</small>`,
  styles: `:host{display:grid;gap:.25rem} .track{display:block;height:6px;border-radius:99px;background:var(--raised);overflow:hidden} i{display:block;height:100%;max-width:100%;border-radius:99px;background:var(--accent)} i.near{background:var(--warn)} i.over{background:var(--out)} small{font-size:.84rem;color:var(--muted);font-weight:500} small.near{color:var(--warn)} small.over{color:var(--out)} small ui-icon{width:1.1em;height:1.1em;margin-right:.3em;vertical-align:-.15em}`,
})
export class BudgetBar { readonly b = input.required<ReturnType<typeof progress>[number]>(); readonly euros = euros; }
