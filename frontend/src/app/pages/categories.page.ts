import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Category, Data } from '../core/data';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { CatIcon } from '../ui/cat-icon';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

@Component({
  selector: 'page-categories', imports: [Topbar, Icon, CatIcon, RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Categorías" back="/ajustes"/><main class="page">
    <div class="seg" role="radiogroup" aria-label="Tipo"><button type="button" role="radio" [attr.aria-checked]="kind() === 'expense'" (click)="kind.set('expense')">Gastos</button><button type="button" role="radio" [attr.aria-checked]="kind() === 'income'" (click)="kind.set('income')">Ingresos</button></div>
    <a class="btn primary" [routerLink]="['/categorias/nueva', kind() === 'income' ? 'ingreso' : 'gasto']"><ui-icon name="plus"/>Nueva categoría</a>
    <section class="panel" aria-label="En uso">@for (c of live(); track c.id; let i = $index, last = $last, first = $first) { <div class="c"><a [routerLink]="['/categorias', c.id]"><cat-icon [icon]="c.icon" [color]="c.color"/><b class="ell grow">{{ c.name }}</b></a>
      <button class="btn ghost icon" type="button" [disabled]="first" (click)="move(i, -1)" [attr.aria-label]="'Subir ' + c.name"><ui-icon name="up"/></button><button class="btn ghost icon" type="button" [disabled]="last" (click)="move(i, 1)" [attr.aria-label]="'Bajar ' + c.name"><ui-icon name="down"/></button></div> } @empty { <p class="muted">No hay ninguna.</p> }</section>
    @if (old().length) { <section class="panel"><h2>Archivadas</h2><p class="small muted">No salen al apuntar, pero sus movimientos se conservan.</p>@for (c of old(); track c.id) { <div class="c"><a [routerLink]="['/categorias', c.id]"><cat-icon [icon]="c.icon" [color]="c.color"/><b class="ell grow">{{ c.name }}</b></a><button class="btn" type="button" (click)="restore(c)">Recuperar</button></div> }</section> }</main>`,
  styles: `.c{display:flex;align-items:center;gap:.2rem} .c a{flex:1;min-width:0;display:flex;align-items:center;gap:.8rem;min-height:56px;color:var(--text);text-decoration:none} .panel{gap:.2rem} .seg{display:flex;background:var(--raised);border-radius:99px;padding:4px} .seg button{flex:1;border:0;background:none;border-radius:99px;min-height:42px;font-weight:600;color:var(--muted)} .seg [aria-checked=true]{background:var(--surface);color:var(--text);box-shadow:var(--shadow)}`,
})
export class CategoriesPage {
  private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly undo = inject(Undo);
  readonly kind = signal<'expense' | 'income'>('expense'); private readonly all = computed(() => this.data.categories().filter((c) => c.kind === this.kind()));
  readonly live = computed(() => this.all().filter((c) => !c.archived)); readonly old = computed(() => this.all().filter((c) => c.archived));
  /** Renumera la lista entera: solo se guardan las que cambian de sitio. */
  move(i: number, d: number) { const l = [...this.live()], [c] = l.splice(i, 1); l.splice(i + d, 0, c); return this.toast.try(() => this.data.run(l.map((x, order) => ({ do: 'edit', id: x.id, changes: { order } })))); }
  async restore(c: Category) { if (await this.toast.try(async () => { await this.data.run([{ do: 'edit', id: c.id, changes: { archived: false } }]); return true; })) this.undo.done(`${c.name} vuelve a estar disponible`); }
}
