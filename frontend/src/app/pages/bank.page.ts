import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { bankChanges, Edit, Item, planBank } from '@shared/src/bank.js';
import { format } from '@shared/src/dates.js';
import { signed } from '@shared/src/format.js';
import { MAX_GROUP } from '@shared/src/ops.js';
import { readSheets, UNREADABLE } from '@shared/src/sheet.js';
import { tagsOf } from '@shared/src/stats.js';
import { Data, Tag } from '../core/data';
import { Incoming } from '../core/incoming';
import { native } from '../core/native';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { BankDialog } from '../ui/bank-dialog';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

const PAGE = 100, WHY = { repetido: 'Parece ya apuntado', propio: 'Parece un traspaso entre tus cuentas', borrado: 'Lo importaste y lo borraste', '': '' };

type Row = Item & { tags: string[]; edit?: Edit };

/** Importar el fichero de Revolut o de ING. Se lee en el dispositivo: al servidor solo llega lo que se elige. */
@Component({
  selector: 'page-bank', imports: [Topbar, Icon, BankDialog], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Importar del banco" back="/movimientos"/><main class="page">
    <section class="panel">@if (!sheets()) { <h2>Elige el fichero</h2><p class="muted"><b>Revolut:</b> en la cuenta, «Extracto», formato Excel o CSV.<br><b>ING:</b> en la web, los movimientos de la cuenta, «Descargar» en Excel.</p><p class="muted">Verás la lista antes de importar nada.@if (native) { También puedes abrir o compartir el fichero desde la aplicación del banco y elegir Ogaspendio. }</p> }
      <label class="btn file" [class.primary]="!sheets()"><ui-icon name="landmark"/>{{ reading() ? 'Leyendo…' : sheets() ? 'Elegir otro fichero' : 'Elegir fichero' }}<input class="sr" type="file" accept=".csv,.xls,.xlsx,.txt,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" (change)="read($any($event.target))"></label>
      @if (error(); as e) { <p class="error" role="alert">{{ e }}</p> }
      @if (sheets() && !data.ready()) { <p role="status">{{ data.state() === 'ok' || data.state() === 'busy' ? 'Preparando tus movimientos, para no repetir ninguno…' : 'La primera vez hace falta conexión, para no repetir lo que ya tengas apuntado.' }}</p> }
      @if (plan(); as p) { <div role="status"><p><b>{{ p.bank ? p.bank + ': ' : '' }}{{ p.items.length }} {{ p.items.length === 1 ? 'movimiento nuevo' : 'movimientos nuevos' }}</b>@if (p.items.length) {, del {{ day(p.items[p.items.length - 1].date) }} al {{ day(p.items[0].date) }} }</p>@for (n of notes(); track n) { <p class="small muted">{{ n }}</p> }</div>
        @if (gone().size; as n) { <p class="small muted gone">{{ n === 1 ? 'Has quitado 1.' : 'Has quitado ' + n + '.' }}<button class="btn ghost" type="button" (click)="gone.set(none)">Recuperar</button></p> } }</section>
    @if (items().length) { <section class="panel"><div class="top"><h2>Qué se importa</h2><button class="btn ghost" type="button" (click)="all()">{{ picked().length === items().length ? 'Ninguno' : 'Todos' }}</button></div>
        <ul>@for (x of shown(); track x.id) { <li><label class="check"><input type="checkbox" [checked]="on(x)" (change)="toggle(x)" [attr.aria-labelledby]="x.id"></label>
          <button class="edit" type="button" (click)="editing.set(x)"><span class="sr">Editar </span><span class="grow" [id]="x.id"><b>{{ x.note || 'Sin nota' }}</b> <small class="muted">{{ day(x.date) }}@if (names(x); as t) { · {{ t }} }@if (x.doubt) { · <em>{{ why[x.doubt] }}</em> }</small></span> <b class="num" [class.in]="x.type === 'income'">{{ signed(x.type === 'income' ? x.amount : -x.amount) }}</b><ui-icon name="edit"/></button>
          <button class="btn ghost icon" type="button" [attr.aria-label]="'Quitar ' + (x.note || 'movimiento sin nota')" (click)="drop(x)"><ui-icon name="close"/></button></li> }</ul>
        @if (shown().length < items().length) { <button class="btn" type="button" (click)="limit.set(limit() + ${PAGE})">Ver más ({{ items().length - shown().length }})</button> }</section>
      <div class="foot"><button class="btn primary" type="button" [disabled]="busy() || !picked().length" (click)="apply()">{{ busy() ? 'Importando…' : 'Importar ' + picked().length }}</button></div> }
    @if (editing(); as x) { <bank-dialog [item]="x" (closed)="edited(x, $event)"/> }</main>`,
  styles: `.file{position:relative} .file:focus-within{outline:3px solid var(--accent);outline-offset:2px} .top{display:flex;justify-content:space-between;align-items:center} ul{list-style:none;padding:0;margin:0} li+li{border-top:1px solid var(--line)} li{display:flex;align-items:center;min-height:60px} .check{display:grid;place-items:center start;width:36px;min-height:60px;flex:none} li input{width:22px;height:22px;accent-color:var(--accent)} .edit{flex:1;min-width:0;display:flex;align-items:center;gap:.5rem;min-height:60px;padding:.5rem 0;border:0;background:none;color:inherit;text-align:left;font-size:1rem} .edit ui-icon{color:var(--muted);font-size:.95rem;flex:none} .gone{display:flex;align-items:center;gap:.4rem} .grow{display:grid;flex:1;min-width:0} .grow b{overflow-wrap:anywhere;font-weight:600} small{font-size:.84rem} em{font-style:normal;color:var(--warn)} .num{white-space:nowrap} .in{color:var(--in)} .foot{position:sticky;bottom:calc(76px + var(--bottom));display:grid;padding:.6rem 0;background:var(--bg)} @media(min-width:960px){.foot{bottom:0}}`,
})
export class BankPage {
  readonly data = inject(Data); private readonly toast = inject(Toast); private readonly undo = inject(Undo); private readonly router = inject(Router); readonly signed = signed; readonly why = WHY;
  readonly sheets = signal<string[][][] | null>(null); readonly reading = signal(false); readonly busy = signal(false); readonly unread = signal(''); readonly limit = signal(PAGE);
  /** Lo que la persona ha cambiado respecto a lo propuesto: así, si llega algo de otro dispositivo, la propuesta se rehace sin perderlo. */
  private readonly turned = signal<ReadonlySet<string>>(new Set());
  /** Lo corregido y lo quitado, por el identificador del fichero. */
  private readonly edits = signal<ReadonlyMap<string, Edit>>(new Map()); readonly none: ReadonlySet<string> = new Set(); readonly gone = signal(this.none); readonly editing = signal<Row | null>(null); readonly native = native;
  private readonly result = computed(() => {
    const s = this.sheets(); if (!s || !this.data.ready()) return { plan: null, error: this.unread() };
    try { return { plan: planBank(s, { movements: this.data.movements(), state: (id) => (this.data.get(id) ? 'alive' : this.data.peek(id) ? 'deleted' : null) }), error: '' }; } catch (e: any) { return { plan: null, error: e.message as string }; }
  });
  readonly plan = computed(() => this.result().plan); readonly error = computed(() => this.result().error || (this.picked().length > MAX_GROUP ? `Son demasiados para una sola vez (máximo ${MAX_GROUP}).` : ''));
  readonly items = computed<Row[]>(() => (this.plan()?.items ?? []).filter((x) => !this.gone().has(x.id)).map((x) => { const edit = this.edits().get(x.id), old = x.back ? this.data.peek(x.id) : null; return { ...x, tags: old ? tagsOf(old as any) : [], ...edit, edit }; }));
  readonly picked = computed(() => this.items().filter((x) => this.on(x))); readonly shown = computed(() => this.items().slice(0, this.limit()));
  readonly notes = computed(() => {
    const p = this.plan()!, n = (k: number, one: string, many: string) => (k ? [k === 1 ? `1 ${one}` : `${k} ${many}`] : []);
    return [...n(p.already, 'ya estaba importado: no se repite.', 'ya estaban importados: no se repiten.'), ...n(p.pending, 'está pendiente y aún puede cambiar: impórtalo cuando se complete.', 'están pendientes y aún pueden cambiar: impórtalos cuando se completen.'),
      ...n(p.void, 'se anuló o se rechazó: no cuenta.', 'se anularon o se rechazaron: no cuentan.'), ...n(p.foreign, 'está en otra moneda y no se importa.', 'están en otra moneda y no se importan.'), ...n(p.unread, 'fila no se ha podido leer.', 'filas no se han podido leer.')];
  });
  constructor() {
    const incoming = inject(Incoming);
    effect(() => { const f = incoming.file(); if (!f || this.busy() || this.reading()) return; incoming.file.set(null); void this.load(async () => { if (!f.bytes) throw new Error(f.error); return f.bytes; }); });
  }
  day(d: string) { return format(d, { day: 'numeric', month: 'short', year: 'numeric' }); }
  on(x: { id: string; doubt: string }) { return !x.doubt !== this.turned().has(x.id); }
  names(x: Row) { return x.tags.map((id) => this.data.get<Tag>(id)?.name).filter(Boolean).join(', '); }
  drop(x: Row) { this.gone.update((s) => new Set(s).add(x.id)); }
  /** Corregir uno lo marca: si se ha mirado, es que se quiere. */
  edited(x: Row, edit: Edit | null) { this.editing.set(null); if (!edit) return; if (Object.keys(edit).length) this.edits.update((m) => new Map(m).set(x.id, { ...m.get(x.id), ...edit })); if (!this.on(x)) this.toggle(x); }
  toggle(x: { id: string }) { this.turned.update((s) => { const n = new Set(s); if (!n.delete(x.id)) n.add(x.id); return n; }); }
  all() { const l = this.items(), to = this.picked().length !== l.length; this.turned.set(new Set(l.filter((x) => !x.doubt !== to).map((x) => x.id))); }
  async read(el: HTMLInputElement) {
    const f = el.files?.[0]; el.value = ''; if (f && !this.reading()) await this.load(async () => new Uint8Array(await f.arrayBuffer()));
  }
  private async load(bytes: () => Promise<Uint8Array>) {
    this.reading.set(true); this.sheets.set(null); this.unread.set(''); this.turned.set(this.none); this.gone.set(this.none); this.edits.set(new Map()); this.editing.set(null); this.limit.set(PAGE);
    try { this.sheets.set(await readSheets(await bytes())); } catch (e: any) { this.unread.set(e.message || UNREADABLE); } this.reading.set(false);
  }
  async apply() {
    const l = this.picked(); if (this.busy() || !l.length || l.length > MAX_GROUP) return; this.busy.set(true);
    const ok = await this.toast.try(async () => { await this.data.run(bankChanges(l, this.data.account(), Date.now())); return true; }); this.busy.set(false);
    if (ok) { this.undo.done(`${l.length} ${l.length === 1 ? 'movimiento importado' : 'movimientos importados'}`); void this.router.navigateByUrl(l.every((x) => x.tags.length) ? '/movimientos' : '/etiquetar'); }
  }
}
