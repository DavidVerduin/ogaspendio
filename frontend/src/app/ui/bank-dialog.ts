import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, input, linkedSignal, output, viewChild } from '@angular/core';
import { Edit, Item } from '@shared/src/bank.js';
import { centsOf } from '@shared/src/exchange.js';
import { MAX_AMOUNT } from '@shared/src/schema.js';
import { Toast } from '../core/toast';
import { DateField } from './date-field';
import { flip, TagPicker } from './tag-picker';

const text = (n: number) => `${Math.floor(n / 100)},${String(n % 100).padStart(2, '0')}`;

/** Corregir un movimiento del banco antes de importarlo. Devuelve solo lo que ha cambiado. */
@Component({
  selector: 'bank-dialog', imports: [DateField, TagPicker], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<dialog #box aria-labelledby="bank-title" (cancel)="$event.preventDefault(); closed.emit(null)"><form (submit)="$event.preventDefault(); save()"><h2 id="bank-title">Antes de importarlo</h2>
    <div class="seg" role="radiogroup" aria-label="Tipo">@for (t of types; track t.id) { <button type="button" role="radio" [attr.aria-checked]="type() === t.id" (click)="setType(t.id)">{{ t.name }}</button> }</div>
    <div class="two"><label class="field"><span>Importe (€)</span><input class="num" [value]="amount()" (input)="amount.set($any($event.target).value)" inputmode="decimal" required autocomplete="off"></label><div class="field"><span>Fecha</span><date-field label="Fecha" [value]="date()" (changed)="date.set($event)"/></div></div>
    <label class="field"><span>Nota</span><input [value]="note()" (input)="note.set($any($event.target).value)" maxlength="300" autocomplete="off"></label>
    <div class="field"><span>Tags</span><tag-picker [kind]="type()" [picked]="tags()" (tapped)="tags.set(flip(tags(), $event))"/></div>
    <footer><button class="btn" type="button" (click)="closed.emit(null)">Cancelar</button><button class="btn primary">Guardar</button></footer></form></dialog>`,
  styles: `dialog{margin:auto;width:min(480px,calc(100vw - 1.5rem));max-height:calc(100dvh - 3rem);border:0;border-radius:var(--r);padding:1.2rem;background:var(--surface);color:var(--text);box-shadow:0 20px 60px rgb(0 0 0/.35);overflow-y:auto} dialog::backdrop{background:rgb(0 0 0/.5)} form{display:grid;gap:1rem} .two{display:grid;grid-template-columns:1fr 1fr;gap:.7rem} .field,.field input{min-width:0} footer{display:grid;grid-template-columns:1fr 1.5fr;gap:.6rem;position:sticky;bottom:-1.2rem;background:var(--surface);padding:.6rem 0}
    .seg{display:flex;background:var(--raised);border-radius:99px;padding:4px} .seg button{flex:1;border:0;background:none;border-radius:99px;min-height:40px;font-weight:600;color:var(--muted)} .seg [aria-checked=true]{background:var(--surface);color:var(--text);box-shadow:var(--shadow)}`,
})
export class BankDialog {
  readonly types = [{ id: 'expense', name: 'Gasto' }, { id: 'income', name: 'Ingreso' }] as const; readonly flip = flip;
  readonly item = input.required<Item & { tags: string[] }>(); /** Nada si se cancela. */ readonly closed = output<Edit | null>();
  private readonly toast = inject(Toast); private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box');
  readonly type = linkedSignal(() => this.item().type); readonly amount = linkedSignal(() => text(this.item().amount)); readonly date = linkedSignal(() => this.item().date); readonly note = linkedSignal(() => this.item().note); readonly tags = linkedSignal(() => this.item().tags);
  constructor() { effect(() => { const el = this.box().nativeElement; if (!el.open) el.showModal(); }); }
  setType(t: Item['type']) { if (t !== this.type()) { this.type.set(t); this.tags.set([]); } }
  save() {
    const amount = centsOf(this.amount().trim()), x = this.item(); if (!amount || amount < 0 || amount > MAX_AMOUNT) return void this.toast.show('El importe no es válido', true);
    const now = { type: this.type(), amount, date: this.date(), note: this.note().trim(), tags: this.tags() };
    this.closed.emit(Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(x[k as keyof typeof now]))));
  }
}
