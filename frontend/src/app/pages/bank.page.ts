import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { bankChanges, planBank } from '@shared/src/bank.js';
import { format } from '@shared/src/dates.js';
import { signed } from '@shared/src/format.js';
import { MAX_GROUP } from '@shared/src/ops.js';
import { plain } from '@shared/src/search.js';
import { readSheets, UNREADABLE } from '@shared/src/sheet.js';
import { Data } from '../core/data';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

const PAGE = 100, WHY = { repetido: 'Parece ya apuntado', propio: 'Parece un traspaso entre tus cuentas', borrado: 'Lo importaste y lo borraste', '': '' };

/** Importar el fichero de Revolut o de ING. Se lee en el dispositivo: al servidor solo llega lo que se elige. */
@Component({
  selector: 'page-bank', imports: [Topbar, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Importar del banco" back="/movimientos"/><main class="page">
    <section class="panel">@if (!sheets()) { <h2>Elige el fichero</h2><p class="muted"><b>Revolut:</b> en la cuenta, «Extracto», formato Excel o CSV.<br><b>ING:</b> en la web, los movimientos de la cuenta, «Descargar» en Excel.</p><p class="muted">Verás la lista antes de importar nada.</p> }
      <label class="btn file" [class.primary]="!sheets()"><ui-icon name="landmark"/>{{ reading() ? 'Leyendo…' : sheets() ? 'Elegir otro fichero' : 'Elegir fichero' }}<input class="sr" type="file" accept=".csv,.xls,.xlsx,.txt,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" (change)="read($any($event.target))"></label>
      @if (error(); as e) { <p class="error" role="alert">{{ e }}</p> }
      @if (plan(); as p) { <div role="status"><p><b>{{ p.bank ? p.bank + ': ' : '' }}{{ p.items.length }} {{ p.items.length === 1 ? 'movimiento nuevo' : 'movimientos nuevos' }}</b>@if (p.items.length) {, del {{ day(p.items[p.items.length - 1].date) }} al {{ day(p.items[0].date) }} }</p>@for (n of notes(); track n) { <p class="small muted">{{ n }}</p> }</div>
        @if (p.items.length) { <label class="field">Apuntarlos en la cuenta<select (change)="chosen.set($any($event.target).value)">@for (a of accounts(); track a.id) { <option [value]="a.id" [selected]="a.id === account()">{{ a.name }}</option> }</select></label> } }</section>
    @if (plan()?.items?.length) { <section class="panel"><div class="top"><h2>Qué se importa</h2><button class="btn ghost" type="button" (click)="all()">{{ picked().length === plan()!.items.length ? 'Ninguno' : 'Todos' }}</button></div>
        <ul>@for (x of shown(); track x.id) { <li><label><input type="checkbox" [checked]="on(x)" (change)="toggle(x)"><span class="grow"><b>{{ x.note || 'Sin nota' }}</b><small class="muted">{{ day(x.date) }}@if (x.doubt) { · <em>{{ why[x.doubt] }}</em> }</small></span><b class="num" [class.in]="x.type === 'income'">{{ signed(x.type === 'income' ? x.amount : -x.amount) }}</b></label></li> }</ul>
        @if (shown().length < plan()!.items.length) { <button class="btn" type="button" (click)="limit.set(limit() + ${PAGE})">Ver más ({{ plan()!.items.length - shown().length }})</button> }</section>
      <div class="foot"><button class="btn primary" type="button" [disabled]="busy() || !picked().length || !account()" (click)="apply()">{{ busy() ? 'Importando…' : 'Importar ' + picked().length }}</button></div> }</main>`,
  styles: `.file{position:relative} .file:focus-within{outline:3px solid var(--accent);outline-offset:2px} .top{display:flex;justify-content:space-between;align-items:center} ul{list-style:none;padding:0;margin:0} li+li{border-top:1px solid var(--line)} li label{display:flex;align-items:center;gap:.8rem;min-height:60px;padding:.5rem 0} li input{width:22px;height:22px;flex:none;accent-color:var(--accent)} .grow{display:grid;min-width:0} .grow b{overflow-wrap:anywhere;font-weight:600} small{font-size:.84rem} em{font-style:normal;color:var(--warn)} .num{white-space:nowrap} .in{color:var(--in)} .foot{position:sticky;bottom:calc(76px + env(safe-area-inset-bottom));display:grid;padding:.6rem 0;background:var(--bg)} @media(min-width:960px){.foot{bottom:0}}`,
})
export class BankPage {
  private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly undo = inject(Undo); private readonly router = inject(Router); readonly signed = signed; readonly why = WHY;
  readonly sheets = signal<string[][][] | null>(null); readonly reading = signal(false); readonly busy = signal(false); readonly unread = signal(''); readonly limit = signal(PAGE); readonly chosen = signal('');
  /** Lo que la persona ha cambiado respecto a lo propuesto: así, si llega algo de otro dispositivo, la propuesta se rehace sin perderlo. */
  private readonly turned = signal<ReadonlySet<string>>(new Set());
  private readonly result = computed(() => {
    const s = this.sheets(); if (!s) return { plan: null, error: this.unread() };
    try { return { plan: planBank(s, { movements: this.data.movements(), state: (id) => (this.data.get(id) ? 'alive' : this.data.peek(id) ? 'deleted' : null) }), error: '' }; } catch (e: any) { return { plan: null, error: e.message as string }; }
  });
  readonly plan = computed(() => this.result().plan); readonly error = computed(() => this.result().error || (this.picked().length > MAX_GROUP ? `Son demasiados para una sola vez (máximo ${MAX_GROUP}).` : ''));
  readonly picked = computed(() => (this.plan()?.items ?? []).filter((x) => this.on(x))); readonly shown = computed(() => (this.plan()?.items ?? []).slice(0, this.limit()));
  readonly accounts = computed(() => this.data.accounts().filter((a) => !a.archived));
  /** La que se llama como el banco; si no hay, la de la última importación. */
  readonly account = computed(() => {
    const l = this.accounts(), bank = this.plan()?.bank, last = this.data.movements().filter((m) => m.id.startsWith('bnk-')).reduce<{ at?: number; account: string } | null>((a, m) => ((m.at ?? 0) > (a?.at ?? -1) ? m : a), null);
    return (l.find((a) => a.id === this.chosen()) ?? l.find((a) => bank && plain(a.name).split(/\W+/).includes(plain(bank))) ?? l.find((a) => a.id === last?.account) ?? l[0])?.id ?? '';
  });
  readonly notes = computed(() => {
    const p = this.plan()!, n = (k: number, one: string, many: string) => (k ? [k === 1 ? `1 ${one}` : `${k} ${many}`] : []);
    return [...n(p.already, 'ya estaba importado: no se repite.', 'ya estaban importados: no se repiten.'), ...n(p.pending, 'está pendiente y aún puede cambiar: impórtalo cuando se complete.', 'están pendientes y aún pueden cambiar: impórtalos cuando se completen.'),
      ...n(p.void, 'se anuló o se rechazó: no cuenta.', 'se anularon o se rechazaron: no cuentan.'), ...n(p.foreign, 'está en otra moneda y no se importa.', 'están en otra moneda y no se importan.'), ...n(p.unread, 'fila no se ha podido leer.', 'filas no se han podido leer.')];
  });
  day(d: string) { return format(d, { day: 'numeric', month: 'short', year: 'numeric' }); }
  on(x: { id: string; doubt: string }) { return !x.doubt !== this.turned().has(x.id); }
  toggle(x: { id: string }) { this.turned.update((s) => { const n = new Set(s); if (!n.delete(x.id)) n.add(x.id); return n; }); }
  all() { const l = this.plan()!.items, to = this.picked().length !== l.length; this.turned.set(new Set(l.filter((x) => !x.doubt !== to).map((x) => x.id))); }
  async read(el: HTMLInputElement) {
    const f = el.files?.[0]; el.value = ''; if (!f || this.reading()) return; this.reading.set(true); this.sheets.set(null); this.unread.set(''); this.turned.set(new Set()); this.limit.set(PAGE); this.chosen.set('');
    try { this.sheets.set(await readSheets(new Uint8Array(await f.arrayBuffer()))); } catch (e: any) { this.unread.set(e.message || UNREADABLE); } this.reading.set(false);
  }
  async apply() {
    const l = this.picked(); if (this.busy() || !l.length || l.length > MAX_GROUP) return; this.busy.set(true);
    const ok = await this.toast.try(async () => { await this.data.run(bankChanges(l, this.account(), Date.now())); return true; }); this.busy.set(false);
    if (ok) { this.undo.done(`${l.length} ${l.length === 1 ? 'movimiento importado' : 'movimientos importados'}`); void this.router.navigateByUrl('/etiquetar'); }
  }
}
