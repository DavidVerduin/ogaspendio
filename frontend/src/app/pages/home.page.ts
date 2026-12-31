import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { euros, signed } from '@shared/src/format.js';
import { balance, byTag, sharesOf, totals, within } from '@shared/src/stats.js';
import { progress } from '@shared/src/budget.js';
import { Data } from '../core/data';
import { Period } from '../core/period';
import { Actions } from '../ui/actions';
import { BudgetBar } from '../ui/budget-bar';
import { ColorIcon } from '../ui/color-icon';
import { Donut } from '../ui/donut';
import { MoveList } from '../ui/move-list';
import { PeriodBar } from '../ui/period-bar';
import { SyncBadge } from '../ui/sync-badge';
import { SyncNotice } from '../ui/sync-notice';
import { TagNotice } from '../ui/tag-notice';
import { Topbar } from '../ui/topbar';
import { Tutorial } from '../ui/tutorial';

/** Resumen del periodo: en qué se ha ido el dinero, cuánto queda y qué se ha apuntado. */
@Component({
  selector: 'page-home', imports: [BudgetBar, SyncNotice, TagNotice, RouterLink, Topbar, SyncBadge, Actions, PeriodBar, Donut, ColorIcon, MoveList, Tutorial], changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(touchstart)': 'touch($event)', '(touchend)': 'swipe($event)' },
  template: `<ui-topbar heading="Inicio" [wide]="true"><sync-badge/></ui-topbar>
    <main class="page"><div class="a"><sync-notice/><tag-notice/><period-bar/>
      <section class="panel sum" aria-label="Resumen"><ui-donut [parts]="parts()" [(active)]="active" [label]="label()">
          @if (focus(); as f) { <small class="muted ell">{{ f.name }}</small><b class="big">{{ euros(f.amount) }}</b><small class="muted">{{ f.pct }} % del gasto</small> } @else { <small class="muted">Balance</small><b class="big" [class.long]="signed(t().net).length > 10" [class.neg]="t().net < 0">{{ signed(t().net) }}</b> }</ui-donut>
        <dl><div><dt>Ingresos</dt><dd class="in">{{ euros(t().income) }}</dd></div><div><dt>Gastos</dt><dd class="out">{{ euros(t().expense) }}</dd></div><div><dt>Saldo hoy</dt><dd><a routerLink="/cuentas" [attr.aria-label]="'Saldo hoy: ' + euros(total()) + '. Ver cuentas'">{{ euros(total()) }}</a></dd></div></dl></section>
      <ui-actions/>
      @if (parts().length) { <section class="panel cats"><h2>En qué se ha ido</h2>@if (shared()) { <p class="small muted">Lo que tiene varios tags cuenta en cada uno, así que juntos suman más que el total.</p> }<ul>@for (c of parts(); track c.id) { <li [class.dim]="active() && active() !== c.id && !(active() === '$resto' && rest().has(c.id))" (pointerenter)="active.set(c.id)" (pointerleave)="active.set(null)"><a routerLink="/movimientos" [queryParams]="{ tag: c.id }"><color-icon [icon]="c.icon" [color]="c.color"/><span class="grow"><b class="ell">{{ c.name }}</b><small class="muted">{{ c.pct }} %</small>@if (budgets().get(c.id); as b) { <budget-bar [b]="b"/> }</span><b class="num">{{ euros(c.amount) }}</b></a></li> }</ul></section> }</div>
      <div class="b">@if (list().length) { <move-list [list]="list()"/> } @else { <section class="panel"><p class="muted">{{ data.movements().length ? 'Nada apuntado en este periodo.' : 'Todavía no hay nada. Toca «Gasto» para apuntar el primero.' }}</p></section> }</div></main><ui-tutorial/>`,
  styles: `:host{display:block;touch-action:pan-y} .a,.b{display:grid;gap:1rem;align-content:start;min-width:0} .page{padding-bottom:5.5rem} .big{font:700 1.6rem var(--display);line-height:1.2;white-space:nowrap} .big.long{font-size:1.2rem} .neg{color:var(--out)} .mid small{max-width:100%} small{font-size:.84rem}
    dl{display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem;text-align:center} dt{font-size:.84rem;color:var(--muted)} dd{margin:0;font-weight:700;font-size:clamp(.86rem,3.9vw,1.05rem);white-space:nowrap} dd a{color:var(--text);text-underline-offset:3px} .in{color:var(--in)} .out{color:var(--out)}
    ul{list-style:none;padding:0;display:grid;gap:.2rem} li{transition:opacity .15s} li a{display:flex;align-items:center;gap:.8rem;min-height:56px;color:var(--text);text-decoration:none} li .grow{display:grid} li color-icon{width:2.4rem;height:2.4rem} .dim{opacity:.45}
    @media(min-width:960px){.page{max-width:1120px;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:1.6rem;padding-bottom:2rem} .big.long{font-size:1.35rem}}`,
})
export class HomePage {
  readonly data = inject(Data); readonly period = inject(Period); readonly euros = euros; readonly signed = signed; readonly active = signal<string | null>(null);
  readonly list = computed(() => within(this.data.movements(), this.period.range())); readonly t = computed(() => totals(this.list()));
  readonly total = computed(() => balance(this.data.movements(), this.data.accounts(), this.period.now()));
  readonly parts = computed(() => { const l = byTag(this.list(), 'expense'), pct = sharesOf(l.map((x) => x.amount), this.t().expense), all = this.data.tags(); return l.map((x, i) => { const c = all.find((k) => k.id === x.tag); return { id: x.tag ?? '$sin', name: c?.name ?? 'Sin tags', icon: c?.icon ?? 'circle-help', color: c?.color ?? '#6f7c86', amount: x.amount, pct: pct[i] }; }); });
  readonly shared = computed(() => this.parts().reduce((a, x) => a + x.amount, 0) > this.t().expense);
  /** Solo al mirar un mes: los presupuestos son mensuales. */
  readonly budgets = computed(() => new Map(this.period.kind() === 'mes' ? progress(this.data.movements(), this.data.budgets(), this.period.date()).map((b) => [b.tag, b]) : []));
  /** Lo que el dónut junta en «Resto». */
  readonly rest = computed(() => new Set(this.parts().length > 7 ? this.parts().slice(6).map((x) => x.id) : []));
  readonly focus = computed(() => { const id = this.active(), l = this.parts(); if (id !== '$resto') return l.find((x) => x.id === id) ?? null; const r = l.filter((x) => this.rest().has(x.id)); return { name: `Otros ${r.length}`, amount: r.reduce((a, x) => a + x.amount, 0), pct: r.reduce((a, x) => a + x.pct, 0) }; });
  readonly label = computed(() => (this.parts().length ? `Gastos por tag: ${this.parts().slice(0, 7).map((x) => `${x.name} ${x.pct} %`).join(', ')}` : 'Sin gastos en este periodo'));
  private from: { x: number; y: number } | null = null;
  touch(e: TouchEvent) { this.from = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }
  /** Deslizar a la izquierda avanza; a la derecha retrocede. Solo si el gesto es claramente horizontal. */
  swipe(e: TouchEvent) { const f = this.from, p = e.changedTouches[0]; this.from = null; if (!f) return; const dx = p.clientX - f.x, dy = p.clientY - f.y; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) { this.active.set(null); this.period.move(dx < 0 ? 1 : -1); } }
}
