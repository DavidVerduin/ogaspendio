import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { euros, signed } from '@shared/src/format.js';
import { byTag, sharesOf, totals, within } from '@shared/src/stats.js';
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
import { Tour } from '../tour/tour';

/** Resumen del periodo: en qué se ha ido el dinero, cuánto queda y qué se ha apuntado. */
@Component({
  selector: 'page-home', imports: [BudgetBar, SyncNotice, TagNotice, RouterLink, Topbar, SyncBadge, Actions, PeriodBar, Donut, ColorIcon, MoveList], changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(touchstart)': 'touch($event)', '(touchend)': 'swipe($event)' },
  template: `<ui-topbar heading="Inicio" [wide]="true"><sync-badge/></ui-topbar>
    <main class="page"><div class="a"><sync-notice/><tag-notice/><period-bar/>
      <section class="sum eco" aria-label="Resumen" [attr.data-picked]="picked()"><ui-donut [parts]="parts()" [active]="active()" (over)="over.set($event)" (pick)="pick($event)" [label]="label()">
          @if (focus(); as f) { <small class="muted ell">{{ f.name }}</small><b class="big" [style.--n]="euros(f.amount).length">{{ euros(f.amount) }}</b><small class="muted">{{ f.pct }} % del gasto</small> }
          @else { <dl [style.--n]="wide()"><div><dt class="sr">Ingresos</dt><dd class="in">{{ signed(t().income) }}</dd></div><div><dt class="sr">Gastos</dt><dd class="out">{{ signed(-t().expense) }}</dd></div><div class="net"><dt class="sr">Saldo</dt><dd class="big">{{ net() }}</dd></div></dl> }</ui-donut></section>
      <ui-actions/>
      @if (parts().length) { <section class="panel cats"><h2>En qué se ha ido</h2>@if (shared()) { <p class="small muted">Lo que tiene varios tags cuenta en cada uno, así que juntos suman más que el total.</p> }<ul>@for (c of parts(); track c.id) { <li [class.on]="active() === c.id || (active() === '$resto' && rest().has(c.id))" (pointerenter)="$event.pointerType === 'mouse' && over.set(c.id)" (pointerleave)="over.set(null)" (focusin)="over.set(c.id)" (focusout)="over.set(null)"><a routerLink="/movimientos" [queryParams]="{ tag: c.id }"><color-icon [icon]="c.icon" [color]="c.color"/><span class="grow"><b class="ell">{{ c.name }}</b><small class="muted">{{ c.pct }} %</small>@if (budgets().get(c.id); as b) { <budget-bar [b]="b"/> }</span><b class="num">{{ euros(c.amount) }}</b></a></li> }</ul></section> }</div>
      <div class="b">@if (list().length) { <move-list [list]="list()"/> } @else { <section class="panel"><p class="muted">{{ data.movements().length ? 'Nada apuntado en este periodo.' : 'Todavía no hay nada. Toca «Gasto» para apuntar el primero.' }}</p></section> }</div></main>`,
  styles: `:host{display:block;touch-action:pan-y;isolation:isolate;overflow-x:clip} .sum{padding:1.4rem 0} .a,.b{display:grid;gap:1rem;align-content:start;min-width:0} .page{padding-bottom:5.5rem} .big{font:700 min(1.6rem,calc(150cqi/var(--n,8))) var(--display);line-height:1.2;white-space:nowrap} small.ell{max-width:88%} small{font-size:.84rem}
    dl{margin:0;display:grid;justify-items:center;gap:.15rem} dd{margin:0;font-weight:700;font-size:min(1.05rem,calc(130cqi/var(--n)));line-height:1.3;white-space:nowrap} dd.big{font-size:min(1.6rem,calc(150cqi/var(--n)))} .net{margin-top:.2rem;padding-top:.2rem;border-top:2px solid var(--line)} .in{color:var(--in)} .out{color:var(--out)}
    ul{list-style:none;padding:0;display:grid;gap:.2rem} li{margin:0 -.6rem;padding:0 .6rem;border-radius:14px;transition:background .15s} li.on{background:var(--raised)} li a{display:flex;align-items:center;gap:.8rem;min-height:56px;color:var(--text);text-decoration:none} li .grow{display:grid} li color-icon{width:2.4rem;height:2.4rem}
    @media(min-width:960px){.page{max-width:1120px;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:1.6rem;padding-bottom:2rem}}`,
})
export class HomePage {
  readonly data = inject(Data); readonly period = inject(Period); readonly euros = euros; readonly signed = signed; readonly over = signal<string | null>(null); readonly picked = signal<string | null>(null); readonly active = computed(() => this.over() ?? this.picked());
  readonly list = computed(() => within(this.data.movements(), this.period.range())); readonly t = computed(() => totals(this.list()));
  /** Lo que queda en el periodo. Con lo de arriba, el centro del dónut se lee como una resta. */
  readonly net = computed(() => { const n = this.t().net; return n < 0 ? signed(n) : euros(n); });
  /** Cuánto ocupa la cifra más larga: la letra se encoge para que quepan en el hueco. */
  readonly wide = computed(() => Math.max(this.net().length, signed(this.t().income).length, signed(-this.t().expense).length));
  readonly parts = computed(() => { const l = byTag(this.list(), 'expense'), pct = sharesOf(l.map((x) => x.amount), this.t().expense), all = this.data.tags(); return l.map((x, i) => { const c = all.find((k) => k.id === x.tag); return { id: x.tag ?? '$sin', name: c?.name ?? 'Sin tags', icon: c?.icon ?? 'circle-help', color: c?.color ?? '#6f7c86', amount: x.amount, pct: pct[i] }; }); });
  readonly shared = computed(() => this.parts().reduce((a, x) => a + x.amount, 0) > this.t().expense);
  /** Solo al mirar un mes: los presupuestos son mensuales. */
  readonly budgets = computed(() => new Map(this.period.kind() === 'mes' ? progress(this.data.movements(), this.data.budgets(), this.period.date()).map((b) => [b.tag, b]) : []));
  /** Lo que el dónut junta en «Resto». */
  readonly rest = computed(() => new Set(this.parts().length > 7 ? this.parts().slice(6).map((x) => x.id) : []));
  readonly focus = computed(() => { const id = this.active(), l = this.parts(); if (id !== '$resto') return l.find((x) => x.id === id) ?? null; const r = l.filter((x) => this.rest().has(x.id)); return { name: `Otros ${r.length}`, amount: r.reduce((a, x) => a + x.amount, 0), pct: r.reduce((a, x) => a + x.pct, 0) }; });
  readonly label = computed(() => (this.parts().length ? `Gastos por tag: ${this.parts().slice(0, 7).map((x) => `${x.name} ${x.pct} %`).join(', ')}` : 'Sin gastos en este periodo'));
  /** Tocar la que ya está elegida la suelta, aunque el ratón siga encima. */
  pick(id: string | null) { const same = id === this.picked(); this.picked.set(same ? null : id); if (same || !id) this.over.set(null); }
  constructor() { inject(Tour).at('inicio', inject(DestroyRef)); }
  private from: { x: number; y: number } | null = null;
  touch(e: TouchEvent) { this.from = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }
  /** Deslizar a la izquierda avanza; a la derecha retrocede. Solo si el gesto es claramente horizontal. */
  swipe(e: TouchEvent) { const f = this.from, p = e.changedTouches[0]; this.from = null; if (!f) return; const dx = p.clientX - f.x, dy = p.clientY - f.y; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) { this.picked.set(null); this.period.move(dx < 0 ? 1 : -1); } }
}
