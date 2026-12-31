import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { euros, signed } from '@shared/src/format.js';
import { tagsOf } from '@shared/src/stats.js';
import { Data, Movement } from '../core/data';
import { ColorIcon } from './color-icon';
import { Icon } from './icon';

/** Una línea de la lista. Se abre al tocarla. */
@Component({
  selector: 'move-row', imports: [RouterLink, ColorIcon, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a [routerLink]="['/movimiento', m().id]"><color-icon [icon]="move() ? 'exchange' : (tags()[0]?.icon ?? 'circle-help')" [color]="tags()[0]?.color ?? '#6f7c86'"/>
    <span class="grow"><b class="ell">{{ move() ? 'Transferencia' : (names() || 'Sin tags') }}</b><small class="muted ell">@if (m().rule) { <ui-icon name="repeat"/><span class="sr">Recurrente. </span> }{{ sub() }}</small></span><b class="num" [class.in]="m().type === 'income'">{{ amount() }}</b></a>`,
  styles: `a{display:flex;align-items:center;gap:.8rem;min-height:60px;padding:.4rem 0;color:var(--text);text-decoration:none} .grow{display:grid} small{font-size:.84rem} small ui-icon{width:1em;height:1em;margin-right:.3em;vertical-align:-.1em} .num{white-space:nowrap} .in{color:var(--in)}`,
})
export class MoveRow {
  private readonly data = inject(Data); readonly m = input.required<Movement>();
  readonly move = computed(() => this.m().type === 'transfer');
  private name(id?: string | null) { return this.data.accounts().find((a) => a.id === id)?.name ?? '(cuenta borrada)'; }
  /** El primero da el icono y el color. */
  readonly tags = computed(() => { const all = this.data.tags(); return tagsOf(this.m()).flatMap((id) => all.find((t) => t.id === id) ?? []); });
  readonly names = computed(() => this.tags().map((t) => t.name).join(', '));
  readonly sub = computed(() => [this.m().note, this.name(this.m().account) + (this.move() ? ` → ${this.name(this.m().toAccount)}` : '')].filter(Boolean).join(' · '));
  readonly amount = computed(() => this.move() ? euros(this.m().amount) : signed(this.m().type === 'income' ? this.m().amount : -this.m().amount));
}
