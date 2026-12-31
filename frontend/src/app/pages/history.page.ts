import { RULE_DEVICE } from '@shared/src/hlc.js';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { dayName, today } from '@shared/src/dates.js';
import { lostAndKept, mergeItems, toChanges, undoneGroups, type Clashed, type Item } from '@shared/src/history.js';
import type { Op } from '@shared/src/ops.js';
import { get } from '../core/api';
import { Data } from '../core/data';
import { Describe } from '../core/describe';
import { Toast } from '../core/toast';
import { fieldName, Undo } from '../core/undo';
import { Icon } from '../ui/icon';
import { SyncBadge } from '../ui/sync-badge';
import { Topbar } from '../ui/topbar';

const PAGE = 40, TIME = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
/** Todo lo que se ha hecho, desde cualquier dispositivo. Cada línea se puede deshacer. */
@Component({
  selector: 'page-history', imports: [Topbar, Icon, SyncBadge], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Histórico" back="/ajustes"><sync-badge/></ui-topbar><main class="page">
    @if (problems().length) { <section class="panel bad"><h2><ui-icon name="alert"/>Con problemas</h2><p class="small muted">El servidor no los admitió y se han retirado de tus datos. Puedes reintentarlo o descartarlo.</p>
      @for (p of problems(); track p.group) { <div class="i"><div class="grow"><b>{{ d.title(p.ops, p.ops.length) }}</b><small class="muted">{{ p.error }}</small></div><button class="btn" type="button" (click)="retry(p)">Reintentar</button><button class="btn ghost" type="button" (click)="data.dismiss(p.group)">Descartar</button></div> }</section> }
    @if (offline()) { <p class="small muted" role="status">Sin conexión: solo se ve lo que hay en este dispositivo.</p> }
    @for (g of days(); track g.day) { <section class="panel"><h3>{{ g.day }}</h3>@for (x of g.items; track x.group) { <article class="i" [class.off]="undone().has(x.group)">
        <div class="grow"><b>{{ d.title(x.ops, x.count) }}</b>@for (l of d.lines(x.ops, x.count); track l) { <small>{{ l }}</small> }<small class="muted">{{ time(x.at) }} · {{ who(x.device) }}{{ x.undoes ? ' · deshace otro cambio' : '' }}{{ undone().has(x.group) ? ' · deshecho' : '' }}{{ x.status === 'pending' ? ' · pendiente de enviar' : '' }}</small>
          @for (c of x.conflicts; track c.opId + c.field) { <div class="clash"><ui-icon name="alert"/><span class="grow">{{ clash(c) }}</span>@if (canRecover(c)) { <button class="btn" type="button" (click)="recover(c)">{{ c.field === '$deleted' ? 'Borrarlo' : 'Usar ' + value(c, 'lost') }}</button> }</div> }</div>
        @if (!undone().has(x.group)) { <button class="btn ghost icon" type="button" (click)="undo.group(x)" [attr.aria-label]="'Deshacer: ' + d.title(x.ops, x.count)"><ui-icon name="undo"/></button> }</article> }</section> } @empty { @if (loaded()) { <section class="panel"><p class="muted">Todavía no hay cambios.</p></section> } }
    @if (more()) { <button class="btn" type="button" (click)="next()">Ver más</button> }</main>`,
  styles: `.i{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;padding:.5rem 0} .i+.i{border-top:1px solid var(--line)} .i .grow{display:grid;gap:.15rem} article.i{flex-wrap:nowrap} small{font-size:.86rem;overflow-wrap:anywhere} .off b{text-decoration:line-through;color:var(--muted)} .panel{gap:.2rem} h2{display:flex;gap:.5rem;align-items:center} .bad h2 ui-icon,.clash>ui-icon{color:var(--warn)}
    .clash{display:flex;flex-wrap:wrap;align-items:center;gap:.6rem;background:var(--raised);border-radius:12px;padding:.6rem .8rem;margin-top:.3rem;font-size:.9rem} .clash .grow{flex:1 1 160px}`,
})
export class HistoryPage {
  readonly data = inject(Data); readonly d = inject(Describe); readonly undo = inject(Undo); private readonly toast = inject(Toast);
  private readonly server = signal<Item[]>([]); private readonly local = signal<Item[]>([]); private readonly names = signal<Record<string, string>>({}); private limit = PAGE;
  readonly problems = signal<{ group: string; error: string; ops: Op[] }[]>([]); readonly more = signal(false); readonly offline = signal(false); readonly loaded = signal(false);
  readonly items = computed(() => mergeItems(this.server(), this.local()).filter((x) => x.status !== 'rejected')); readonly undone = computed(() => undoneGroups(this.items()));
  readonly days = computed(() => { const out: { day: string; items: Item[] }[] = [], now = today(); for (const x of this.items()) { const day = dayName(today(new Date(x.at)), now); if (out.at(-1)?.day !== day) out.push({ day, items: [] }); out.at(-1)!.items.push(x); } return out; });
  constructor() {
    // Se vuelve a leer tras cada cambio y cada sincronización.
    effect(() => { this.data.pending(); this.data.rejected(); this.data.movements(); this.data.tags(); this.data.prefs(); const s = this.data.state(); untracked(() => { void this.read(); if (s === 'ok') void this.load(); else if (s === 'offline') { this.offline.set(true); this.loaded.set(true); } }); });
    void this.data.seeNotices();
  }
  private async read() { this.local.set(await this.data.groups(this.limit)); this.problems.set(await this.data.problems()); }
  private async load(before?: number) {
    try {
      const r = await get<{ items: Item[]; more: boolean; devices: Record<string, string> }>(`/history${before ? `?before=${before}` : ''}`); this.names.set(r.devices); this.offline.set(false);
      // La primera página se refresca sin perder las que ya se habían pedido.
      const had = this.server(); this.server.set(mergeItems(r.items, had)); if (before || !had.length) this.more.set(r.more);
    } catch { this.offline.set(true); this.more.set(this.local().length >= this.limit); }
    this.loaded.set(true);
  }
  next() { this.limit += PAGE; const s = this.server(); void this.read(); return this.load(s.length ? Math.min(...s.map((x) => x.seq!)) : undefined); }
  time(ms: number) { return TIME.format(ms); }
  who(device: string) { return device === RULE_DEVICE ? 'recurrente' : device === this.data.device ? 'este dispositivo' : this.names()[device] || 'otro dispositivo'; }
  value(c: Clashed, k: 'lost' | 'kept') { return this.undo.value(c.field, lostAndKept(c)[k]); }
  clash(c: Clashed) { return c.field === '$deleted' ? 'Se borró en un dispositivo y se cambió en otro. Se ha conservado.' : `${fieldName(c.field)} se cambió a la vez en dos dispositivos: quedó ${this.value(c, 'kept')} y se descartó ${this.value(c, 'lost')}.`; }
  canRecover(c: Clashed) { const now = this.data.get(c.entityId); return Boolean(now) && (c.field === '$deleted' || String(now[c.field] ?? '') !== String(lostAndKept(c).lost ?? '')); }
  async recover(c: Clashed) { if (await this.toast.try(async () => { await this.data.run([c.field === '$deleted' ? { do: 'delete', id: c.entityId } : { do: 'edit', id: c.entityId, changes: { [c.field]: lostAndKept(c).lost } }]); return true; })) this.undo.done(c.field === '$deleted' ? 'Borrado' : 'Valor recuperado'); }
  async retry(p: { group: string; ops: Op[] }) { if (await this.toast.try(async () => { await this.data.run(toChanges(p.ops)); return true; })) await this.data.dismiss(p.group); }
}
