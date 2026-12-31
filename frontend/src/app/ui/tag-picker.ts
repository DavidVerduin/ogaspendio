import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { Data } from '../core/data';
import { Icon } from './icon';

/** Elegir uno o varios tags. El primero que se toca da el icono y el color al movimiento. */
@Component({
  selector: 'tag-picker', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div role="group" [attr.aria-label]="label()">@for (t of choices(); track t.id) { <button type="button" [attr.aria-pressed]="picked().includes(t.id)" (click)="toggle(t.id)"><ui-icon [name]="t.icon" [style.color]="t.color"/><span class="ell">{{ t.name }}</span></button> } @empty { <p class="muted">Todavía no hay tags de este tipo. Se crean en Ajustes, en «Tags».</p> }</div>`,
  styles: `div{display:flex;flex-wrap:wrap;gap:.4rem} button{display:inline-flex;align-items:center;gap:.45rem;max-width:100%;min-height:44px;padding:0 .85rem;border:1px solid var(--line);border-radius:99px;background:var(--surface);color:var(--text);font-weight:600;font-size:.92rem} [aria-pressed=true]{background:var(--raised);border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}`,
})
export class TagPicker {
  private readonly data = inject(Data);
  readonly kind = input.required<string>(); readonly label = input('Tags'); readonly picked = model<string[]>([]);
  readonly choices = computed(() => this.data.tags().filter((t) => t.kind === this.kind() && (!t.archived || this.picked().includes(t.id))));
  toggle(id: string) { this.picked.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); }
}
