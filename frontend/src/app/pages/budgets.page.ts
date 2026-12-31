import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { budgetId, progress } from '@shared/src/budget.js';
import { centsOf } from '@shared/src/exchange.js';
import { euros } from '@shared/src/format.js';
import { MAX_AMOUNT } from '@shared/src/schema.js';
import { Data, Tag } from '../core/data';
import { Period } from '../core/period';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { BudgetBar } from '../ui/budget-bar';
import { ColorIcon } from '../ui/color-icon';
import { SyncBadge } from '../ui/sync-badge';
import { Topbar } from '../ui/topbar';

/** Límite de gasto al mes de cada tag. Se toca uno, se escribe el importe y listo. */
@Component({
  selector: 'page-budgets', imports: [Topbar, SyncBadge, ColorIcon, BudgetBar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Presupuestos" back="/ajustes"><sync-badge/></ui-topbar><main class="page"><p class="muted">Lo máximo que quieres gastar al mes. Al apuntar un gasto te avisa si te acercas.</p>
    @if (total(); as t) { <section class="panel sum" aria-label="Este mes"><span class="muted">Este mes</span><b class="num">{{ euros(t.spent) }} <small class="muted">de {{ euros(t.limit) }}</small></b></section> }
    <section class="panel">@for (x of list(); track x.c.id) { <div class="b"><button type="button" class="line" [attr.aria-expanded]="open() === x.c.id" (click)="toggle(x.c, x.b?.limit)"><color-icon [icon]="x.c.icon" [color]="x.c.color"/><span class="grow"><b class="ell">{{ x.c.name }}</b>@if (x.b) { <budget-bar [b]="x.b"/> } @else { <small class="muted">Sin límite</small> }</span></button>
      @if (open() === x.c.id) { <form (submit)="$event.preventDefault(); save(x.c)"><label class="field grow"><span>Límite al mes (€)</span><input [value]="text()" (input)="text.set($any($event.target).value)" inputmode="decimal" placeholder="0,00" autocomplete="off"></label><button class="btn primary">Guardar</button>@if (x.b) { <button class="btn" type="button" (click)="remove(x.c)">Quitar</button> }</form> }</div> }</section></main>`,
  styles: `.sum{gap:.1rem;justify-items:center} .sum b{font-size:1.6rem} .sum small{font-size:1rem;font-weight:500} .panel{gap:.2rem} .line{display:flex;align-items:center;gap:.8rem;width:100%;min-height:64px;padding:.4rem 0;border:0;background:none;text-align:left} .line .grow{display:grid;gap:.15rem} small{font-size:.84rem} form{display:flex;flex-wrap:wrap;gap:.6rem;align-items:end;padding:.2rem 0 .8rem} form .field{flex:1 1 140px}`,
})
export class BudgetsPage {
  private readonly data = inject(Data); private readonly period = inject(Period); private readonly toast = inject(Toast); private readonly undo = inject(Undo); readonly euros = euros; readonly open = signal<string | null>(null); readonly text = signal('');
  private readonly state = computed(() => progress(this.data.movements(), this.data.budgets(), this.period.now()));
  /** Primero los que tienen límite, de más apurado a menos. */
  readonly list = computed(() => { const tags = this.data.tags().filter((c) => c.kind === 'expense'), s = this.state(), has = new Set(s.map((b) => b.tag)); return [...s.flatMap((b) => { const c = tags.find((k) => k.id === b.tag); return c ? [{ c, b: b as typeof b | null }] : []; }), ...tags.filter((c) => !c.archived && !has.has(c.id)).map((c) => ({ c, b: null }))]; });
  readonly total = computed(() => { const l = this.list().flatMap((x) => x.b ?? []); return l.length ? { spent: l.reduce((a, b) => a + b.spent, 0), limit: l.reduce((a, b) => a + b.limit, 0) } : null; });
  toggle(c: Tag, limit?: number) { if (this.open() === c.id) { this.open.set(null); return; } this.text.set(limit ? `${Math.floor(limit / 100)},${String(limit % 100).padStart(2, '0')}` : ''); this.open.set(c.id); }
  async save(c: Tag) {
    const t = this.text().trim(), amount = t ? centsOf(t) : null; if (!amount || amount < 0 || amount > MAX_AMOUNT) { this.toast.show('El límite no es un importe válido', true); return; }
    if (await this.toast.try(async () => { await this.data.run([{ do: 'set', entity: 'budget', id: budgetId(c.id), fields: { tag: c.id, amount } }]); return true; })) { this.open.set(null); this.undo.done(`Límite de ${c.name}: ${euros(amount)} al mes`); }
  }
  async remove(c: Tag) { if (await this.toast.try(async () => { await this.data.run([{ do: 'delete', id: budgetId(c.id) }]); return true; })) { this.open.set(null); this.undo.done(`${c.name} ya no tiene límite`); } }
}
