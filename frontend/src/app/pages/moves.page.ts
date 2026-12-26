import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { signed } from '@shared/src/format.js';
import { matcher } from '@shared/src/search.js';
import { effectOn, totals, within } from '@shared/src/stats.js';
import { Data } from '../core/data';
import { Period } from '../core/period';
import { Actions } from '../ui/actions';
import { Icon } from '../ui/icon';
import { MoveList } from '../ui/move-list';
import { PeriodBar } from '../ui/period-bar';
import { SyncBadge } from '../ui/sync-badge';
import { Topbar } from '../ui/topbar';

/** Todos los movimientos. Al buscar se mira en todas las fechas; si no, en el periodo elegido. */
@Component({
  selector: 'page-moves', imports: [Topbar, SyncBadge, PeriodBar, MoveList, Icon, Actions], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Movimientos"><sync-badge/></ui-topbar><main class="page">
    <label class="find"><ui-icon name="search"/><span class="sr">Buscar</span><input type="search" [value]="q()" (input)="q.set($any($event.target).value)" placeholder="Buscar nota, categoría o importe" enterkeyhint="search" autocomplete="off"></label>
    @if (acc(); as a) { <button class="chip" type="button" (click)="clear()">{{ a.name }}<ui-icon name="close"/><span class="sr">Quitar filtro</span></button> }
    @if (cat(); as c) { <button class="chip" type="button" (click)="clear()">{{ c.name }}<ui-icon name="close"/><span class="sr">Quitar filtro</span></button> }
    @if (!match()) { <period-bar/> }
    <p class="count" role="status"><span class="muted">{{ list().length }} {{ list().length === 1 ? 'movimiento' : 'movimientos' }}{{ match() ? ' en todas las fechas' : '' }}</span><b class="num">{{ signed(net()) }}</b></p>
    @if (list().length) { <move-list [list]="list()" [key]="q() + (categoria() ?? '') + (cuenta() ?? '')" [removable]="true"/> } @else { <section class="panel"><p class="muted">{{ match() ? 'No hay nada que coincida.' : 'Nada apuntado en este periodo.' }}</p></section> }
    <ui-actions/></main>`,
  styles: `.find{position:relative;display:block} .find ui-icon{position:absolute;left:1rem;top:50%;transform:translateY(-50%);color:var(--muted)} .find input{width:100%;min-height:50px;border:1px solid var(--line);border-radius:99px;background:var(--surface);padding:0 1rem 0 2.9rem;font-size:1rem} .chip{justify-self:start;display:inline-flex;align-items:center;gap:.4rem;min-height:44px;border:0;border-radius:99px;padding:0 1rem;background:var(--raised);font-weight:600} .count{display:flex;justify-content:space-between}
    @media(min-width:960px){ui-actions{order:-1}}`,
})
export class MovesPage {
  private readonly data = inject(Data); private readonly period = inject(Period); private readonly router = inject(Router);
  /** Identificador de categoría, en la dirección: así «atrás» quita el filtro. */
  readonly categoria = input<string>(); readonly cuenta = input<string>(); readonly q = signal(''); readonly signed = signed; readonly match = computed(() => matcher(this.q()));
  readonly cat = computed(() => { const id = this.categoria(); return id ? (this.data.categories().find((c) => c.id === id) ?? { name: 'Sin categoría' }) : null; });
  readonly acc = computed(() => { const id = this.cuenta(); return id ? (this.data.accounts().find((a) => a.id === id) ?? { name: 'Cuenta borrada' }) : null; });
  readonly list = computed(() => {
    const m = this.match(), id = this.categoria(), acc = this.cuenta(), cats = new Map(this.data.categories().map((c) => [c.id, c.name])), accs = new Map(this.data.accounts().map((a) => [a.id, a.name]));
    const all = m ? this.data.movements().filter((x) => m([x.note, cats.get(x.category ?? ''), accs.get(x.account), accs.get(x.toAccount ?? '')], x.amount)) : within(this.data.movements(), this.period.range());
    const base = acc ? all.filter((x) => x.account === acc || x.toAccount === acc) : all;
    return id ? base.filter((x) => (cats.has(id) ? x.category === id : !cats.has(x.category ?? ''))) : base;
  });
  readonly net = computed(() => { const a = this.cuenta(); return a ? this.list().reduce((s, m) => s + effectOn(m, a), 0) : totals(this.list()).net; });
  clear() { this.router.navigate(['/movimientos']); }
}
