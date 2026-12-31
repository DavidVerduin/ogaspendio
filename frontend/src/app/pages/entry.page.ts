import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnDestroy, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { progress } from '@shared/src/budget.js';
import { evaluate, hasOperation, press, toExpr } from '@shared/src/calc.js';
import { format, today } from '@shared/src/dates.js';
import { euros } from '@shared/src/format.js';
import { tagsOf } from '@shared/src/stats.js';
import { Data, Movement } from '../core/data';
import { Ogacount } from '../core/ogacount';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { Usage } from '../core/usage';
import { ColorIcon } from '../ui/color-icon';
import { Icon } from '../ui/icon';
import { Keypad } from '../ui/keypad';
import { ShareDialog } from '../ui/share-dialog';
import { flip } from '../ui/tag-picker';

const ACCOUNT = 'ogaspendio.cuenta';

/** Apuntar o modificar. Al crear, tocar un tag guarda: importe y tag, nada más es obligatorio. Con «Varios» se eligen los que hagan falta y se guarda con el botón. */
@Component({
  selector: 'page-entry', imports: [Keypad, Icon, ColorIcon, ShareDialog], changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'sharing() || close()' },
  template: `@if (ready()) { <main [class]="type()"><header><button class="btn ghost icon" type="button" (click)="close()" aria-label="Cerrar"><ui-icon name="close"/></button>
      <h1 class="sr">{{ id() ? 'Modificar' : 'Apuntar' }} {{ names[type()] }}</h1>
      <div class="seg" role="radiogroup" aria-label="Tipo"><button type="button" role="radio" [disabled]="locked()" [attr.aria-checked]="type() === 'expense'" (click)="setType('expense')">Gasto</button><button type="button" role="radio" [disabled]="locked()" [attr.aria-checked]="type() === 'income'" (click)="setType('income')">Ingreso</button><button type="button" role="radio" [disabled]="locked()" [attr.aria-checked]="type() === 'transfer'" (click)="setType('transfer')"><span class="sr">Transferencia</span><span aria-hidden="true">Traspaso</span></button></div>
      @if (id()) { <button class="btn ghost icon" type="button" (click)="remove()" aria-label="Borrar"><ui-icon name="trash"/></button> } @else { <span class="btn icon ghost" aria-hidden="true"></span> }</header>
    <section class="left"><output class="amount num" [class.empty]="!expr()" [class.ask]="ask()" aria-live="polite" aria-label="Importe"><span>{{ expr() || '0' }}@if (!op()) { <small>€</small> }</span>@if (op()) { <small>= {{ cents() === null ? 'no válido' : euros(cents()!) }}</small> }</output>
      <div class="opts"><label><span class="sr">Fecha</span><input type="date" [value]="date()" (change)="setDate($any($event.target).value)" aria-label="Fecha"></label>
        <label><span class="sr">Cuenta</span><select [class.full]="type() === 'transfer'" (change)="account.set($any($event.target).value); usage.field('cuenta')" [attr.aria-label]="type() === 'transfer' ? 'Desde la cuenta' : 'Cuenta'">@for (a of accounts(); track a.id) { <option [value]="a.id" [selected]="a.id === account()">{{ a.name }}</option> }</select></label>
        <div class="note"><input [value]="note()" (input)="note.set($any($event.target).value)" (change)="noted()" maxlength="300" placeholder="Añadir nota" aria-label="Nota" enterkeyhint="done" (keydown.enter)="$any($event.target).blur()">@if (id() && type() === 'expense' && !locked()) { <button class="btn" type="button" (click)="share()"><ui-icon name="users"/>Repartir</button> }</div></div></section>
    <section class="cats" [attr.aria-label]="type() === 'transfer' ? 'Cuenta de destino' : 'Tags'">@if (type() === 'transfer') { <p class="to">¿A qué cuenta va?</p>@for (a of targets(); track a.id) { <button type="button" [attr.aria-pressed]="to() === a.id" (click)="aim(a.id)"><color-icon [icon]="a.icon" [color]="a.color"/><span>{{ a.name }}</span></button> } @empty { @if (data.ready()) { <p class="to">Necesitas otra cuenta. Se crean en «Cuentas».</p> } } } @else { @if (choices().length > 1) { <button type="button" class="many" [attr.aria-pressed]="many()" (click)="several()"><color-icon icon="tags" color="#34454f"/><span>Varios</span></button> } @for (c of choices(); track c.id) { <button type="button" [attr.aria-pressed]="tags().includes(c.id)" (click)="pick(c.id)"><color-icon [icon]="c.icon" [color]="c.color"/><span>{{ c.name }}</span></button> } }
      @if (!data.ready()) { <div class="wait" role="status">@if (data.state() === 'ok' || data.state() === 'busy') { <p>Preparando tus tags…</p> } @else { <p>La primera vez hace falta conexión para preparar tus tags.</p><button class="btn" type="button" (click)="data.sync()">Reintentar</button> }</div> }</section>
    <section class="pad">@if (locked()) { <div class="oga"><p><ui-icon name="users"/>Tu parte de {{ euros(saved()?.whole ?? 0) }}. {{ mine() ? 'Está en Ogacount' : 'Viene de Ogacount' }}: el importe se cambia allí.</p>@if (mine()) { <button class="btn" type="button" [disabled]="working()" (click)="unshare()">Dejar de repartir</button> }</div> } @else { <ui-keypad (key)="key($event)" (enter)="save()"/> }@if (id() || tags().length || to()) { <button class="btn primary save" type="button" (click)="usage.tap('guardar'); save()">{{ id() ? 'Guardar cambios' : 'Guardar' }}</button> }</section></main>
    @if (sharing()) { <share-dialog [moves]="[saved()!]" (closed)="shared($event)"/> } }`,
  styles: `main{--tone:var(--out);height:100dvh;display:grid;grid-template-rows:auto auto minmax(96px,1fr) auto;gap:.5rem;padding:calc(.4rem + env(safe-area-inset-top)) .8rem calc(.7rem + env(safe-area-inset-bottom));max-width:560px;margin:auto} main.income{--tone:var(--in)} main.transfer{--tone:var(--accent)} .to{grid-column:1/-1;font-weight:600;padding:.2rem .3rem}
    header{display:flex;justify-content:space-between;align-items:center} .seg{display:flex;background:var(--raised);border-radius:99px;padding:4px} .seg button{border:0;background:none;border-radius:99px;min-height:40px;padding:0 clamp(.7rem,3.4vw,1.2rem);font-weight:600;color:var(--muted)} .seg [aria-checked=true]{background:var(--surface);color:var(--tone);box-shadow:var(--shadow)}
    .left{display:grid;gap:.5rem} .amount{display:grid;justify-items:center;font-size:clamp(2.4rem,13vw,3.6rem);color:var(--tone);line-height:1.1;min-height:1.6em;align-content:center;overflow-wrap:anywhere;text-align:center} .amount small{font-size:.5em;margin-left:.15em;font-weight:600} .amount.empty{color:var(--muted)} .ask{animation:s .3s} @keyframes s{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}
    .opts{display:grid;grid-template-columns:1fr 1fr;gap:.45rem} .opts input,.opts select{width:100%;min-height:44px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--text);padding:0 .7rem;font-size:1rem} .note{grid-column:1/-1;display:flex;gap:.45rem} .note .btn{flex:none;min-height:44px;padding:0 .9rem} .oga{display:grid;gap:.7rem;padding:1rem;border-radius:16px;background:var(--raised)} .oga ui-icon{margin-right:.5rem;vertical-align:-.15em}
    .cats{overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(80px,1fr));gap:.3rem;align-content:start;overscroll-behavior:contain;padding:3px} .cats button{border:0;background:none;border-radius:16px;padding:.45rem .1rem;display:grid;justify-items:center;gap:.3rem;min-width:0;font-size:.75rem;font-weight:600;color:var(--text)} .cats button span{max-width:100%;overflow:hidden;text-overflow:ellipsis} .cats .many{outline:2px dashed var(--line);outline-offset:-2px} .cats button:active,.cats [aria-pressed=true]{background:var(--raised);box-shadow:inset 0 0 0 2px var(--accent)}
    .cats .wait{grid-column:1/-1;display:grid;justify-items:center;gap:.6rem;padding:1rem;text-align:center;color:var(--muted)} .cats .wait p{margin:0} .cats .wait button{display:inline-flex;font-size:1rem;padding:0 1.2rem;background:var(--raised)}
    .pad{display:grid;gap:.5rem} .save{min-height:52px}
    @media(min-width:960px){main{max-width:920px;height:auto;min-height:100dvh;grid-template:auto auto 1fr/380px 1fr;gap:1rem 2.5rem;align-content:center;padding:2rem} header{grid-column:1/-1} .left{grid-area:2/1} .pad{grid-area:3/1;align-content:start} .cats{grid-area:2/2/4/3;grid-template-columns:repeat(4,1fr);overflow:visible;gap:.6rem} .cats button{font-size:.84rem;padding:.8rem 0} .cats button:hover{background:var(--raised)} .cats color-icon{width:3.4rem;height:3.4rem;font-size:1.2rem}}`,
})
export class EntryPage implements OnInit, OnDestroy {
  readonly data = inject(Data); private readonly router = inject(Router); private readonly location = inject(Location); private readonly toast = inject(Toast); private readonly undo = inject(Undo); readonly usage = inject(Usage); private readonly oga = inject(Ogacount);
  readonly id = input<string>(); readonly kind = input<string>();
  readonly type = signal<Movement['type']>('expense'); readonly expr = signal(''); readonly tags = signal<string[]>([]); readonly many = signal(false); readonly account = signal(''); readonly date = signal(today()); readonly note = signal(''); readonly to = signal<string | null>(null); readonly names = { expense: 'gasto', income: 'ingreso', transfer: 'transferencia' }; readonly ask = signal(false);
  readonly cents = computed(() => evaluate(this.expr())); readonly op = computed(() => hasOperation(this.expr())); readonly euros = euros;
  readonly choices = computed(() => this.data.tags().filter((c) => c.kind === this.type() && (!c.archived || this.tags().includes(c.id))));
  readonly accounts = computed(() => this.data.accounts().filter((a) => !a.archived || a.id === this.account()));
  readonly targets = computed(() => this.data.accounts().filter((a) => a.id !== this.account() && (!a.archived || a.id === this.to())));
  readonly saved = computed(() => (this.id() ? (this.data.movements().find((m) => m.id === this.id()) ?? null) : null));
  /** Está en Ogacount: aquí el importe es solo mi parte y lo decide él. `mine`: lo repartí yo desde aquí. */
  readonly locked = computed(() => Boolean(this.saved()?.shared)); readonly mine = computed(() => { const m = this.saved(); return m ? this.oga.mine(m) : false; }); readonly sharing = signal(false); readonly working = signal(false);
  /** Sin esto, los campos se pintan un instante antes de tener sus datos, y lo escrito en ese hueco se perdería. */
  readonly ready = signal(false);
  private busy = false; private fresh = false; private lastNote = '';

  ngOnInit() { this.fill(); this.ready.set(true); }
  private fill() {
    const m = this.id() ? this.data.get<Movement>(this.id()!) : null;
    if (this.id() && !m) { this.toast.show('Ese movimiento ya no existe', true); this.leave(); return; }
    if (m) { this.type.set(m.type); this.to.set(m.toAccount ?? null); this.expr.set(toExpr(m.amount)); this.fresh = true; this.tags.set(tagsOf(m)); this.many.set(this.tags().length > 1); this.account.set(m.account); this.date.set(m.date); this.note.set((this.lastNote = m.note ?? '')); this.usage.start('edit', m.type); return; }
    this.type.set(this.kind() === 'ingreso' ? 'income' : this.kind() === 'transferencia' ? 'transfer' : 'expense'); this.usage.start('create', this.type());
    const last = localStorage.getItem(ACCOUNT), list = this.accounts(); this.account.set((list.find((a) => a.id === last) ?? list[0])?.id ?? '');
  }
  ngOnDestroy() { this.usage.end('cancelled'); } // si ya terminó, no hace nada
  /** Solo anota que la nota se ha rellenado, corregido o vaciado. En iOS tocar un tag no saca el foco: por eso también se llama al guardar. */
  noted() { if (this.note() !== this.lastNote) { this.lastNote = this.note(); this.usage.field('nota', !this.note().trim()); } }
  setType(t: Movement['type']) { if (t !== this.type()) { this.type.set(t); this.usage.type(t); this.tags.set([]); this.to.set(null); } }
  setDate(v: string) { if (v) { this.date.set(v); this.usage.field('fecha'); } }
  /** Al modificar, la primera cifra sustituye al importe que había, como en una calculadora. */
  key(k: string) { this.usage.tap(/^[\d,]$/.test(k) ? 'cifra' : k === 'borrar' || k === 'vaciar' ? 'borrar' : 'calculo'); this.expr.update((e) => press(this.fresh && /^[\d,]$/.test(k) ? '' : e, k)); this.fresh = false; }
  pick(id: string) {
    this.noted();
    if (this.many()) { const l = this.tags(); this.tags.set(flip(l, id)); if (l.length) this.usage.tap('categoria'); else this.usage.field('categoria'); return; }
    this.tags.set([id]); this.usage.field('categoria'); if (!this.id() && this.cents()) this.save(); else if (!this.cents()) this.shake();
  }
  /** Al dejar de elegir varios se queda el primero. */
  several() { this.many.update((v) => !v); this.usage.tap('varios'); if (!this.many()) this.tags.update((l) => l.slice(0, 1)); }
  /** Elegir el destino guarda, igual que elegir un tag. */
  aim(id: string) { this.noted(); this.to.set(id); this.usage.field('destino'); if (!this.id() && this.cents()) this.save(); else if (!this.cents()) this.shake(); }
  private shake() { this.ask.set(false); setTimeout(() => this.ask.set(true)); }

  /** Guarda lo que hay en pantalla. No devuelve nada si falta algo o si falla. */
  private async store() {
    this.noted();
    const amount = this.cents(); if (!amount) return void this.shake();
    const move = this.type() === 'transfer';
    if (!move && !this.id() && !this.tags().length) return void this.toast.show('Elige un tag');
    if (!this.account()) this.account.set(this.accounts()[0]?.id ?? '');
    if (move && (!this.to() || this.to() === this.account())) return void this.toast.show('Elige otra cuenta de destino');
    if (this.busy) return; this.busy = true; // un doble toque no apunta dos veces
    const f = { type: this.type(), amount, date: this.date(), tags: move ? [] : this.tags(), account: this.account(), toAccount: move ? this.to() : null, note: this.note().trim() };
    const ok = await this.toast.try(async () => { const r = await this.data.run([this.id() ? { do: 'edit', id: this.id()!, changes: this.note().trim() || this.data.get(this.id()!)?.note ? f : { ...f, note: this.data.get(this.id()!)?.note ?? null } } : { do: 'create', entity: 'movement', fields: { ...f, at: Date.now() } }]); return { saved: Boolean(r), group: r?.group ?? null, id: this.id() ?? r?.created[0] }; });
    this.busy = false; return ok;
  }
  async save() {
    const ok = await this.store(); if (!ok) return;
    const amount = this.cents()!, move = this.type() === 'transfer', what = { expense: 'Gasto', income: 'Ingreso', transfer: 'Transferencia' }[this.type()];
    localStorage.setItem(ACCOUNT, this.account()); this.usage.end('saved', ok.id, ok.group);
    if (ok.saved) this.undo.done(`${what} de ${euros(amount)} ${move ? 'guardada' : 'guardado'}${this.date() === today() ? '' : ` · ${format(this.date(), { day: 'numeric', month: 'short' })}`}${this.warn()}`);
    this.leave();
  }
  /** Si el gasto deja el presupuesto de su mes cerca del límite o pasado, se dice en el mismo aviso. */
  private warn() {
    const b = this.type() === 'expense' ? progress(this.data.movements(), this.data.budgets().filter((x) => this.tags().includes(x.tag)), this.date())[0] : null; if (!b || b.state === 'ok') return '';
    return `. ${this.data.get(b.tag)?.name}: ${b.state === 'over' ? `te pasas ${euros(-b.left)}` : `quedan ${euros(b.left)}`} este mes`.replace(' este mes', this.date().slice(0, 7) === today().slice(0, 7) ? ' este mes' : ' ese mes');
  }
  /** Se reparte lo guardado: antes se guarda lo que se haya cambiado en pantalla. */
  async share() { if (await this.store()) this.sharing.set(true); }
  shared(done: boolean) { this.sharing.set(false); if (done) { this.usage.end('saved', this.id()); this.leave(); } }
  async unshare() {
    const m = this.saved(); if (!m || this.working() || !confirm('Se borrará del grupo de Ogacount y aquí volverá a contar entero. ¿Seguir?')) return; this.working.set(true);
    if (await this.toast.try(async () => { await this.oga.unshare([m]); return true; }, 'Ya no está repartido')) { this.expr.set(toExpr(this.saved()!.amount)); this.fresh = true; } this.working.set(false);
  }
  async remove() { const there = this.mine(); if (await this.toast.try(async () => { await this.data.run([{ do: 'delete', id: this.id()! }]); return true; })) { this.usage.end('deleted', this.id()); this.undo.done(there ? 'Borrado aquí. En Ogacount sigue estando' : 'Borrado'); this.leave(); } }
  close() { this.leave(); }
  private leave() { if (history.state?.navigationId > 1) this.location.back(); else this.router.navigateByUrl('/', { replaceUrl: true }); }
}
