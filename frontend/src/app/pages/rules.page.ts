import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { shortDay } from '@shared/src/dates.js';
import { euros, signed } from '@shared/src/format.js';
import { everyText, nextDate } from '@shared/src/repeat.js';
import { tagsOf } from '@shared/src/stats.js';
import { Data, Rule } from '../core/data';
import { Period } from '../core/period';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { ColorIcon } from '../ui/color-icon';
import { Icon } from '../ui/icon';
import { SyncBadge } from '../ui/sync-badge';
import { Topbar } from '../ui/topbar';

/** Lo que se apunta solo y cuándo toca lo siguiente. */
@Component({
  selector: 'page-rules', imports: [SyncBadge, Topbar, Icon, ColorIcon, RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Recurrentes" back="/ajustes"><sync-badge/></ui-topbar><main class="page"><a class="btn primary" routerLink="/recurrentes/nuevo"><ui-icon name="plus"/>Nuevo recurrente</a>
    <section class="panel">@for (r of list(); track r.rule.id) { <div class="r" [class.off]="r.rule.paused || !r.next"><a class="grow" [routerLink]="['/recurrentes', r.rule.id]"><color-icon [icon]="r.icon" [color]="r.color"/><span class="t"><b class="ell">{{ r.name }}</b><small class="muted">{{ r.every }} · {{ r.when }}</small></span><b class="num" [class.in]="r.rule.type === 'income'">{{ r.amount }}</b></a>
      <button class="btn ghost icon" type="button" (click)="toggle(r.rule)" [attr.aria-label]="(r.rule.paused ? 'Reanudar ' : 'Pausar ') + r.name"><ui-icon [name]="r.rule.paused ? 'play' : 'pause'"/></button></div> } @empty { <p class="muted">El alquiler, la nómina, una suscripción… Lo que añadas aquí se apunta solo el día que toca.</p> }</section></main>`,
  styles: `.r{display:flex;align-items:center} .r .grow{display:flex;align-items:center;gap:.8rem;min-height:64px;color:var(--text);text-decoration:none} .t{display:grid;flex:1;min-width:0} small{font-size:.84rem} .num{white-space:nowrap} .in{color:var(--in)} .off color-icon{filter:grayscale(1)} .panel{gap:.2rem}`,
})
export class RulesPage {
  private readonly data = inject(Data); private readonly period = inject(Period); private readonly toast = inject(Toast); private readonly undo = inject(Undo);
  /** Primero lo que toca antes; al final, lo parado y lo terminado. */
  readonly list = computed(() => {
    const now = this.period.now(), tags = this.data.tags(), accs = this.data.accounts();
    return this.data.rules().map((rule) => {
      const own = tagsOf(rule).flatMap((id) => tags.find((x) => x.id === id) ?? []), c = own[0], move = rule.type === 'transfer', next = nextDate(rule, now);
      return { rule, next, icon: move ? 'exchange' : (c?.icon ?? 'circle-help'), color: c?.color ?? '#6f7c86', name: rule.note || (move ? `Transferencia a ${accs.find((a) => a.id === rule.toAccount)?.name ?? '(cuenta borrada)'}` : (own.map((x) => x.name).join(', ') || 'Sin tags')), every: everyText(rule.unit, rule.every),
        when: rule.paused ? 'En pausa' : next ? `próximo: ${shortDay(next, now)}` : 'Terminado', amount: move ? euros(rule.amount) : signed(rule.type === 'income' ? rule.amount : -rule.amount) };
    }).sort((a, b) => { const k = (x: typeof a) => (x.rule.paused ? '~' : (x.next ?? '~~')) + x.name; return k(a) < k(b) ? -1 : 1; });
  });
  /** Al reanudar, `from` evita que se apunte de golpe lo que tocaba durante la pausa. */
  async toggle(r: Rule) { if (await this.toast.try(async () => { await this.data.run([{ do: 'edit', id: r.id, changes: r.paused ? { paused: false, from: this.period.now() } : { paused: true } }]); return true; })) this.undo.done(r.paused ? 'Reanudado' : 'En pausa: no se apuntará nada'); }
}
