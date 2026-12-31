import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { euros, signed } from '@shared/src/format.js';
import { periodName, periodOf, tagsOf, within } from '@shared/src/stats.js';
import { average, byMonth, change, compare, pair } from '@shared/src/trends.js';
import { Data } from '../core/data';
import { Period } from '../core/period';
import { Tour } from '../tour/tour';
import { ColorIcon } from '../ui/color-icon';
import { MonthBars } from '../ui/month-bars';
import { SyncBadge } from '../ui/sync-badge';
import { Topbar } from '../ui/topbar';

/** Cómo cambia el gasto: doce meses de un vistazo y en qué se nota la diferencia. */
@Component({
  selector: 'page-stats', imports: [Topbar, SyncBadge, MonthBars, ColorIcon, RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Estadísticas"><sync-badge/></ui-topbar><main class="page">
    <section class="panel total" aria-label="Saldo"><span><b>Saldo hoy</b><small class="muted">Todo lo ingresado menos todo lo gastado</small></span><b class="num">{{ euros(balance()) }}</b></section>
    <label class="field"><span>Qué quieres ver</span><select (change)="what.set($any($event.target).value)"><option value="expense" [selected]="what() === 'expense'">Todos los gastos</option><option value="income" [selected]="what() === 'income'">Todos los ingresos</option><optgroup label="Un tag">@for (c of data.tags(); track c.id) { <option [value]="c.id" [selected]="what() === c.id">{{ c.name }}</option> }</optgroup></select></label>
    <section class="panel" aria-label="Evolución"><div class="head"><div><small class="muted">{{ name(shown().from) }}</small><b class="num">{{ euros(shown().amount) }}</b></div>@if (mean() !== null) { <div class="r"><small class="muted">Media al mes</small><b class="num">{{ euros(mean()!) }}</b></div> }</div>
      <month-bars [months]="months()" [(month)]="month" [(hover)]="hover" [label]="title() + ' por mes'"/>
      <details><summary>Ver como tabla</summary><table><thead><tr><th scope="col">Mes</th><th scope="col">{{ title() }}</th></tr></thead><tbody>@for (m of rows(); track m.from) { <tr><th scope="row">{{ name(m.from) }}</th><td class="num">{{ euros(m.amount) }}</td></tr> }</tbody></table></details></section>
    <section class="panel" aria-label="Comparación"><h2>{{ name(month()) }}, comparado</h2><div class="seg" role="radiogroup" aria-label="Comparar con"><button type="button" role="radio" [attr.aria-checked]="back() === 'mes'" (click)="back.set('mes')">Mes anterior</button><button type="button" role="radio" [attr.aria-checked]="back() === 'anio'" (click)="back.set('anio')">Hace un año</button></div>
      <p class="sum"><b class="num">{{ delta(sum().diff) }}</b>&ngsp;<span class="muted">{{ word(sum()) }} que en {{ prevName() }}: {{ euros(sum().now) }} frente a {{ euros(sum().before) }}.@if (p().partial) { Se comparan los dos meses hasta el día {{ day() }}. }</span></p>
      @if (!single()) { <ul>@for (r of diffs(); track r.tag) { <li><a routerLink="/movimientos" [queryParams]="{ tag: r.tag ?? '$sin' }"><color-icon [icon]="r.icon" [color]="r.color"/><span class="grow"><b class="ell">{{ r.name }}</b><small class="muted">{{ euros(r.before) }} → {{ euros(r.now) }}</small></span><span class="d"><b class="num">{{ delta(r.diff) }}</b>@if (r.pct !== null) { <small class="muted">{{ r.pct > 0 ? '+' : '' }}{{ r.pct }} %</small> } @else { <small class="muted">nuevo</small> }</span></a></li> } @empty { <li class="muted">Nada apuntado en ninguno de los dos.</li> }</ul> }</section></main>`,
  styles: `.total{display:flex;justify-content:space-between;align-items:center;gap:1rem} .total span{display:grid} .total .num{font-size:1.3rem;white-space:nowrap} .head{display:flex;justify-content:space-between;gap:1rem} .head div{display:grid} .head b{font-size:1.5rem} .head .r{text-align:right} .head .r b{font-size:1.1rem} small{font-size:.84rem} .head div:first-child small::first-letter,h2::first-letter{text-transform:uppercase}
    summary{min-height:44px;display:flex;align-items:center;color:var(--accent);font-weight:600;cursor:pointer} table{width:100%;border-collapse:collapse} th,td{text-align:left;padding:.4rem 0;border-top:1px solid var(--line);font-weight:500} td,th:last-child:not([scope=row]){text-align:right}
    .seg{display:flex;background:var(--raised);border-radius:99px;padding:4px} .seg button{flex:1;border:0;background:none;border-radius:99px;min-height:40px;font-weight:600;color:var(--muted)} .seg [aria-checked=true]{background:var(--surface);color:var(--text);box-shadow:var(--shadow)} .sum b{font-size:1.2rem}
    ul{list-style:none;padding:0} li a{display:flex;align-items:center;gap:.8rem;min-height:60px;color:var(--text);text-decoration:none} .grow,.d{display:grid} .d{text-align:right;white-space:nowrap}`,
})
export class StatsPage {
  readonly data = inject(Data); private readonly period = inject(Period); readonly euros = euros; readonly balance = computed(() => this.data.balance(this.period.now()));
  /** «expense», «income» o el identificador de un tag. */
  readonly what = signal('expense'); readonly month = signal(periodOf('mes', this.period.now()).from); readonly back = signal<'mes' | 'anio'>('mes'); readonly hover = signal<string | null>(null);
  readonly single = computed(() => this.what() !== 'expense' && this.what() !== 'income');
  private readonly type = computed(() => (this.single() ? (this.data.tags().find((c) => c.id === this.what())?.kind ?? 'expense') : this.what()));
  readonly title = computed(() => (this.single() ? (this.data.tags().find((c) => c.id === this.what())?.name ?? '') : this.what() === 'income' ? 'Ingresos' : 'Gastos'));
  private readonly moves = computed(() => this.data.movements().filter((m) => m.type === this.type() && (!this.single() || tagsOf(m).includes(this.what()))));
  readonly months = computed(() => byMonth(this.moves(), this.period.now())); readonly rows = computed(() => [...this.months()].reverse()); readonly mean = computed(() => average(this.months(), this.period.now()));
  readonly shown = computed(() => { const id = this.hover() ?? this.month(); return this.months().find((m) => m.from === id) ?? this.months()[this.months().length - 1]; });
  readonly p = computed(() => pair(this.month(), this.back(), this.period.now())); readonly day = computed(() => Number(this.p().cur.to.slice(8))); readonly prevName = computed(() => this.name(this.p().prev.from).toLowerCase());
  readonly diffs = computed(() => compare(this.moves(), this.type(), this.p().cur, this.p().prev).map((r) => { const c = this.data.tags().find((k) => k.id === r.tag); return { ...r, pct: change(r.now, r.before), name: c?.name ?? 'Sin tags', icon: c?.icon ?? 'circle-help', color: c?.color ?? '#6f7c86' }; }));
  /** De los movimientos, no de las líneas de abajo: lo que tiene varios tags sale en varias. */
  readonly sum = computed(() => { const of = (p: { from: string; to: string }) => within(this.moves(), p).reduce((a, m) => a + m.amount, 0), now = of(this.p().cur), before = of(this.p().prev); return { now, before, diff: now - before }; });
  constructor() { inject(Tour).at('estadisticas', inject(DestroyRef)); }
  name(d: string) { return periodName('mes', d, this.period.now()); }
  delta(n: number) { return n ? signed(n) : euros(0); }
  word(s: { diff: number }) { return s.diff > 0 ? 'más' : s.diff < 0 ? 'menos' : 'lo mismo'; }
}
