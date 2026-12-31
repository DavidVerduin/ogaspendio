import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Data, Tag } from '../core/data';
import { Icon } from './icon';

/** Pone o quita un tag de la lista, conservando el orden: el primero da el icono y el color al movimiento. */
export const flip = (l: string[], id: string) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]);

/** Tags para tocar. Quien lo usa decide qué pasa al tocar uno: marcarlo, o guardar y seguir. */
@Component({
  selector: 'tag-picker', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div role="group" [attr.aria-label]="label()">@for (t of choices(); track t.id) { <button type="button" [attr.aria-pressed]="picked().includes(t.id) ? 'true' : some().includes(t.id) ? 'mixed' : 'false'" (click)="tapped.emit(t.id)"><ui-icon [name]="t.icon" [style.color]="t.color"/><span class="ell">{{ t.name }}</span>@if (some().includes(t.id)) { <small class="muted">en algunos</small> }</button> } @empty { <p class="muted">Todavía no hay tags de este tipo. Se crean en Ajustes, en «Tags».</p> }</div>`,
  styles: `div{display:flex;flex-wrap:wrap;gap:.4rem} button{display:inline-flex;align-items:center;gap:.45rem;max-width:100%;min-height:44px;padding:0 .85rem;border:1px solid var(--line);border-radius:99px;background:var(--surface);color:var(--text);font-weight:600;font-size:.92rem} small{font-weight:500} [aria-pressed=true]{background:var(--raised);border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)} [aria-pressed=mixed]{border-style:dashed;border-color:var(--accent)}`,
})
export class TagPicker {
  private readonly data = inject(Data);
  readonly kind = input.required<string>(); readonly label = input('Tags'); readonly picked = input<string[]>([]); readonly some = input<string[]>([]);
  /** Solo estos, y en este orden. */
  readonly only = input<string[] | null>(null); readonly tapped = output<string>();
  readonly choices = computed<Tag[]>(() => { const all = this.data.tags().filter((t) => t.kind === this.kind() && (!t.archived || this.picked().includes(t.id) || this.some().includes(t.id))), only = this.only(); return only ? only.flatMap((id) => all.find((t) => t.id === id) ?? []) : all; });
}
