import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { euros } from '@shared/src/format.js';
import { balances } from '@shared/src/stats.js';
import { Account, Data } from '../core/data';
import { Period } from '../core/period';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { ColorIcon } from '../ui/color-icon';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

/** Cuentas y cuánto hay en cada una. */
@Component({
  selector: 'page-wallets', imports: [Topbar, Icon, ColorIcon, RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Cuentas" back="/ajustes"/><main class="page"><section class="panel total"><span class="muted">Saldo total hoy</span><b>{{ euros(total()) }}</b></section>
    <div class="row"><a class="btn primary grow" routerLink="/cuentas/nueva"><ui-icon name="plus"/>Nueva cuenta</a>@if (live().length > 1) { <a class="btn grow" routerLink="/nuevo/transferencia"><ui-icon name="exchange"/>Transferir</a> }</div>
    <section class="panel" aria-label="En uso">@for (a of live(); track a.id; let i = $index, first = $first, last = $last) { <div class="c"><a class="grow" routerLink="/movimientos" [queryParams]="{ cuenta: a.id }"><color-icon [icon]="a.icon" [color]="a.color"/><span class="t"><b class="ell">{{ a.name }}</b><span class="num" [class.neg]="of(a) < 0">{{ euros(of(a)) }}</span></span></a>
      <button class="btn ghost icon" type="button" [disabled]="first" (click)="move(i, -1)" [attr.aria-label]="'Subir ' + a.name"><ui-icon name="up"/></button><button class="btn ghost icon" type="button" [disabled]="last" (click)="move(i, 1)" [attr.aria-label]="'Bajar ' + a.name"><ui-icon name="down"/></button><a class="btn ghost icon" [routerLink]="['/cuentas', a.id]" [attr.aria-label]="'Editar ' + a.name"><ui-icon name="edit"/></a></div> } @empty { <p class="muted">No hay ninguna.</p> }</section>
    @if (old().length) { <section class="panel"><h2>Archivadas</h2><p class="small muted">No salen al apuntar, pero su saldo sigue contando en el total.</p>@for (a of old(); track a.id) { <div class="c"><a class="grow" [routerLink]="['/cuentas', a.id]"><color-icon [icon]="a.icon" [color]="a.color"/><span class="t"><b class="ell">{{ a.name }}</b><span class="num">{{ euros(of(a)) }}</span></span></a><button class="btn" type="button" (click)="restore(a)">Recuperar</button></div> }</section> }</main>`,
  styles: `.total{justify-items:center;gap:.2rem} .total b{font:700 2rem var(--display)} .c{display:flex;align-items:center} .c .grow{display:flex;align-items:center;gap:.8rem;min-height:64px;color:var(--text);text-decoration:none} .t{display:grid;min-width:0} .neg{color:var(--out)} .panel{gap:.2rem} .c .icon{width:42px}`,
})
export class WalletsPage {
  private readonly data = inject(Data); private readonly period = inject(Period); private readonly toast = inject(Toast); private readonly undo = inject(Undo); readonly euros = euros;
  readonly live = computed(() => this.data.accounts().filter((a) => !a.archived)); readonly old = computed(() => this.data.accounts().filter((a) => a.archived));
  private readonly sums = computed(() => balances(this.data.movements(), this.data.accounts(), this.period.now())); readonly total = computed(() => [...this.sums().values()].reduce((a, b) => a + b, 0));
  of(a: Account) { return this.sums().get(a.id) ?? 0; }
  move(i: number, d: number) { const l = [...this.live()], [a] = l.splice(i, 1); l.splice(i + d, 0, a); return this.toast.try(() => this.data.run(l.map((x, order) => ({ do: 'edit', id: x.id, changes: { order } })))); }
  async restore(a: Account) { if (await this.toast.try(async () => { await this.data.run([{ do: 'edit', id: a.id, changes: { archived: false } }]); return true; })) this.undo.done(`${a.name} vuelve a estar disponible`); }
}
