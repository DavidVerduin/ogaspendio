import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { randomId } from '@shared/client/engine.js';
import { addDays } from '@shared/src/dates.js';
import { centsOf, decimalOf } from '@shared/src/exchange.js';
import { datesUntil, nextDate, pendingRepeats } from '@shared/src/repeat.js';
import { MAX_AMOUNT } from '@shared/src/schema.js';
import { Data, Rule } from '../core/data';
import { Period } from '../core/period';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

/** Crear o cambiar un recurrente. Cambiarlo solo afecta a lo que aún no se ha apuntado. */
@Component({
  selector: 'page-rule', imports: [Topbar, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (ready()) { <ui-topbar [heading]="id() ? 'Recurrente' : 'Nuevo recurrente'" back="/recurrentes"/><main class="page"><form class="panel" (submit)="$event.preventDefault(); save()">
      <div class="seg" role="radiogroup" aria-label="Tipo">@for (t of types; track t.id) { <button type="button" role="radio" [attr.aria-checked]="type() === t.id" (click)="setType(t.id)">{{ t.name }}</button> }</div>
      <label class="field"><span>Importe (€)</span><input class="big num" [value]="amount()" (input)="amount.set($any($event.target).value)" inputmode="decimal" placeholder="0,00" required autocomplete="off"></label>
      @if (type() !== 'transfer') { <label class="field"><span>Categoría</span><select (change)="category.set($any($event.target).value)"><option value="" [selected]="!category()" disabled>Elige una</option>@for (c of categories(); track c.id) { <option [value]="c.id" [selected]="c.id === category()">{{ c.name }}</option> }</select></label> }
      <label class="field"><span>{{ type() === 'transfer' ? 'Desde la cuenta' : 'Cuenta' }}</span><select (change)="account.set($any($event.target).value)">@for (a of accounts(); track a.id) { <option [value]="a.id" [selected]="a.id === account()">{{ a.name }}</option> }</select></label>
      @if (type() === 'transfer') { <label class="field"><span>A la cuenta</span><select (change)="to.set($any($event.target).value)"><option value="" [selected]="!to()" disabled>Elige una</option>@for (a of accounts(); track a.id) { @if (a.id !== account()) { <option [value]="a.id" [selected]="a.id === to()">{{ a.name }}</option> } }</select></label> }
      <label class="field"><span>Nota</span><input [value]="note()" (input)="note.set($any($event.target).value)" maxlength="300" placeholder="Alquiler, gimnasio…" autocomplete="off"></label>
      <div class="two"><label class="field"><span>Se repite cada</span><input type="number" min="1" max="99" step="1" [value]="every()" (input)="every.set(+$any($event.target).value)" required></label><label class="field"><span>Unidad</span><select (change)="unit.set($any($event.target).value)">@for (u of units; track u.id) { <option [value]="u.id" [selected]="u.id === unit()">{{ every() === 1 ? u.one : u.many }}</option> }</select></label></div>
      <div class="two"><label class="field"><span>{{ id() ? 'Próxima vez' : 'Primera vez' }}</span><input type="date" [value]="date()" [min]="min()" (change)="date.set($any($event.target).value)" required></label><label class="field"><span>Hasta (opcional)</span><input type="date" [value]="end()" (change)="end.set($any($event.target).value)"></label></div>
      @if (now()) { <p class="small muted" role="status">{{ now() === 1 ? 'Al guardar se apuntará 1 movimiento.' : 'Al guardar se apuntarán ' + now() + ' movimientos, uno por cada fecha pasada.' }}</p> }
      <button class="btn primary">Guardar</button></form>
      @if (id()) { <button class="btn danger" type="button" (click)="remove()"><ui-icon name="trash"/>Borrar</button><p class="small muted">Lo que ya se ha apuntado se queda como está.</p> }</main> }`,
  styles: `.seg{display:flex;background:var(--raised);border-radius:99px;padding:4px} .seg button{flex:1;border:0;background:none;border-radius:99px;min-height:40px;font-weight:600;color:var(--muted)} .seg [aria-checked=true]{background:var(--surface);color:var(--text);box-shadow:var(--shadow)} .field input.big{font-size:1.6rem} .two{display:grid;grid-template-columns:1fr 1fr;gap:.7rem} .field,.field input{min-width:0}`,
})
export class RulePage implements OnInit {
  private readonly data = inject(Data); private readonly period = inject(Period); private readonly toast = inject(Toast); private readonly undo = inject(Undo); private readonly location = inject(Location);
  readonly types = [{ id: 'expense', name: 'Gasto' }, { id: 'income', name: 'Ingreso' }, { id: 'transfer', name: 'Traspaso' }] as const;
  readonly units = [{ id: 'dia', one: 'día', many: 'días' }, { id: 'semana', one: 'semana', many: 'semanas' }, { id: 'mes', one: 'mes', many: 'meses' }, { id: 'anio', one: 'año', many: 'años' }] as const;
  readonly id = input<string>(); readonly ready = signal(false); private newId = randomId(); private old: Rule | null = null; private shown = '';
  readonly type = signal<Rule['type']>('expense'); readonly amount = signal(''); readonly category = signal(''); readonly account = signal(''); readonly to = signal(''); readonly note = signal('');
  readonly every = signal(1); readonly unit = signal<Rule['unit']>('mes'); readonly date = signal(''); readonly end = signal('');
  readonly categories = computed(() => this.data.categories().filter((c) => c.kind === this.type() && (!c.archived || c.id === this.category()))); readonly accounts = computed(() => this.data.accounts().filter((a) => !a.archived || a.id === this.account() || a.id === this.to()));
  /** Al crear se admite hasta un año atrás. Al cambiar, el pasado ya está apuntado. */
  readonly min = computed(() => (this.id() ? this.period.now() : addDays(this.period.now(), -366)));
  readonly now = computed(() => (this.id() || !this.date() || !this.validEvery() ? 0 : datesUntil(this.schedule(), this.period.now()).length));
  private validEvery() { return Number.isInteger(this.every()) && this.every() >= 1 && this.every() <= 99; }
  private schedule() { return { id: this.id() ?? this.newId, type: this.type(), amount: 1, account: this.account(), start: this.date(), unit: this.unit(), every: this.every(), end: this.end() || null }; }

  ngOnInit() {
    const today = this.period.now(), r = this.id() ? this.data.get<Rule>(this.id()!) : null;
    if (this.id() && !r) { this.toast.show('Ese recurrente ya no existe', true); this.location.back(); return; }
    this.date.set(today); this.account.set(this.data.accounts().find((a) => !a.archived)?.id ?? '');
    if (r) { this.old = r; this.type.set(r.type); this.amount.set(`${Math.floor(r.amount / 100)},${String(r.amount % 100).padStart(2, '0')}`); this.category.set(r.category ?? ''); this.account.set(r.account); this.to.set(r.toAccount ?? ''); this.note.set(r.note ?? ''); this.every.set(r.every); this.unit.set(r.unit); this.end.set(r.end ?? ''); this.date.set((this.shown = nextDate(r, today) ?? today)); }
    this.ready.set(true);
  }
  setType(t: Rule['type']) { if (t !== this.type()) { this.type.set(t); this.category.set(''); this.to.set(''); } }
  async save() {
    const text = this.amount().trim(), amount = text ? centsOf(text, decimalOf([text])) : null, move = this.type() === 'transfer', bad = (s: string) => this.toast.show(s, true);
    if (!amount || amount < 0 || amount > MAX_AMOUNT) return bad('El importe no es válido');
    if (!move && !this.category()) return bad('Elige una categoría');
    if (move && (!this.to() || this.to() === this.account())) return bad('Elige otra cuenta de destino');
    if (!this.validEvery()) return bad('Las repeticiones van de 1 a 99');
    const o = this.old, moved = !o || this.date() !== this.shown || this.unit() !== o.unit || this.every() !== o.every;
    if (!this.date() || (moved && this.date() < this.min())) return bad(this.id() ? 'La próxima vez no puede ser anterior a hoy' : 'La primera vez puede ser, como mucho, de hace un año');
    if (this.end() && this.end() < this.date()) return bad('La fecha final es anterior a la primera');
    // Si cambia el calendario, empieza a contar desde la fecha elegida: lo anterior ya está apuntado con el de antes.
    const f = { type: this.type(), amount, category: move ? null : this.category(), account: this.account(), toAccount: move ? this.to() : null, note: this.note().trim(), unit: this.unit(), every: this.every(), end: this.end() || null, ...(moved ? { start: this.date(), from: o ? this.date() : null } : {}) };
    const id = this.id() ?? this.newId, rule = { ...this.schedule(), ...o, ...f, id } as Rule;
    const due = pendingRepeats([rule], this.period.now(), (x) => Boolean(this.data.peek(x)));
    // En el mismo grupo: deshacer quita el recurrente y lo que apuntó al crearse.
    if (await this.toast.try(async () => { await this.data.run([this.id() ? { do: 'edit', id, changes: f } : { do: 'create', entity: 'rule', id, fields: { ...f, paused: false } }, ...due]); return true; })) { this.undo.done(due.length ? `Guardado, con ${due.length} ${due.length === 1 ? 'movimiento' : 'movimientos'}` : 'Recurrente guardado'); this.location.back(); }
  }
  async remove() { if (await this.toast.try(async () => { await this.data.run([{ do: 'delete', id: this.id()! }]); return true; })) { this.undo.done('Recurrente borrado'); this.location.back(); } }
}
