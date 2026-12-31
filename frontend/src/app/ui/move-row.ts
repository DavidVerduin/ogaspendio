import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { euros, signed } from '@shared/src/format.js';
import { tagsOf } from '@shared/src/stats.js';
import { Data, Movement } from '../core/data';
import { ColorIcon } from './color-icon';
import { Icon } from './icon';

/** Una línea de la lista. Se abre al tocarla o, si se están eligiendo varias, se marca. */
@Component({
  selector: 'move-row', imports: [RouterLink, ColorIcon, Icon, NgTemplateOutlet], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (picking()) { <button class="r" type="button" role="checkbox" [attr.aria-checked]="picked()" (click)="pick.emit()"><span class="box" [class.on]="picked()">@if (picked()) { <ui-icon name="check"/> }</span><ng-container [ngTemplateOutlet]="line"/></button> } @else { <a class="r" [routerLink]="['/movimiento', m().id]"><ng-container [ngTemplateOutlet]="line"/></a> }
    <ng-template #line><color-icon [icon]="move() ? 'exchange' : (tags()[0]?.icon ?? 'circle-help')" [color]="tags()[0]?.color ?? '#6f7c86'"/>
    <span class="grow"><b class="ell">{{ move() ? 'Transferencia' : (names() || 'Sin tags') }}</b><small class="muted ell">@if (m().rule) { <ui-icon name="repeat"/><span class="sr">Recurrente. </span> }@if (m().shared) { <ui-icon name="users"/><span class="sr">Repartido. </span> }{{ sub() }}</small></span><b class="num" [class.in]="m().type === 'income'">{{ amount() }}</b></ng-template>`,
  styles: `.r{display:flex;align-items:center;gap:.8rem;width:100%;min-height:60px;padding:.4rem 0;border:0;background:none;text-align:left;color:var(--text);text-decoration:none} .grow{display:grid} small{font-size:.84rem} small ui-icon{width:1em;height:1em;margin-right:.3em;vertical-align:-.1em} .num{white-space:nowrap} .in{color:var(--in)}
    .box{flex:none;display:grid;place-items:center;width:24px;height:24px;border:2px solid var(--muted);border-radius:8px} .box.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)} .box ui-icon{width:16px;height:16px}`,
})
export class MoveRow {
  private readonly data = inject(Data); readonly m = input.required<Movement>(); readonly picking = input(false); readonly picked = input(false); readonly pick = output<void>();
  readonly move = computed(() => this.m().type === 'transfer');
  private name(id?: string | null) { return this.data.accounts().find((a) => a.id === id)?.name ?? '(cuenta borrada)'; }
  /** El primero da el icono y el color. */
  readonly tags = computed(() => { const all = this.data.tags(); return tagsOf(this.m()).flatMap((id) => all.find((t) => t.id === id) ?? []); });
  readonly names = computed(() => this.tags().map((t) => t.name).join(', '));
  readonly sub = computed(() => [this.m().shared && this.m().whole ? `de ${euros(this.m().whole!)}` : '', this.m().note, this.name(this.m().account) + (this.move() ? ` → ${this.name(this.m().toAccount)}` : '')].filter(Boolean).join(' · '));
  readonly amount = computed(() => this.move() ? euros(this.m().amount) : signed(this.m().type === 'income' ? this.m().amount : -this.m().amount));
}
