import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { addDays, dayName, format } from '@shared/src/dates.js';
import { Period } from '../core/period';
import { Calendar } from './calendar';
import { Icon } from './icon';

/** Campo de fecha: enseña el día con palabras y abre el calendario. Con `steps`, además, flechas para ir al día anterior o al siguiente. */
@Component({
  selector: 'date-field', imports: [Calendar, Icon], changeDetection: ChangeDetectionStrategy.OnPush, host: { '[class.steps]': 'steps()' },
  template: `@if (steps()) { <button type="button" class="s" aria-label="Día anterior" [disabled]="off(-1)" (click)="step(-1)"><ui-icon name="prev"/></button> }
    <button type="button" class="d" aria-haspopup="dialog" [attr.aria-label]="label() + ': ' + (value() ? long() : 'Sin fecha')" (click)="open.set(true)">@if (!steps()) { <ui-icon name="calendar"/> }<span [class.none]="!value()">{{ value() ? short() : 'Sin fecha' }}</span></button>
    @if (steps()) { <button type="button" class="s" aria-label="Día siguiente" [disabled]="off(1)" (click)="step(1)"><ui-icon name="next"/></button> }
    @if (open()) { <ui-calendar [value]="value()" [min]="min()" [max]="max()" [label]="label()" [optional]="optional()" (picked)="pick($event)" (closed)="open.set(false)"/> }`,
  styles: `:host{display:flex;min-width:0;border:1px solid var(--line);border-radius:12px;background:var(--surface)} button{border:0;background:none;min-height:46px;color:var(--text)} .d{flex:1;min-width:0;display:flex;align-items:center;gap:.6rem;padding:0 .8rem;text-align:left;border-radius:11px} .d span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .d ui-icon,.none{color:var(--muted)}
    :host(.steps) button{min-height:42px} :host(.steps) .d{justify-content:center;min-width:5.6rem;padding:0 .1rem;font-weight:600} .s{display:grid;place-items:center;width:40px;color:var(--accent);border-radius:11px} .s:disabled{color:var(--line);cursor:default}`,
})
export class DateField {
  readonly value = input(''); readonly min = input(''); readonly max = input(''); readonly label = input('Fecha'); readonly optional = input(false); readonly steps = input(false);
  /** Cadena vacía: sin fecha. */ readonly changed = output<string>(); readonly open = signal(false); private readonly now = inject(Period).now;
  private year() { return this.value().slice(0, 4) === this.now().slice(0, 4) ? {} : { year: this.steps() ? '2-digit' : 'numeric' } as const; }
  /** Hoy, Ayer y Mañana con palabras; el resto, «mar, 15 dic». */
  readonly short = computed(() => { const n = dayName(this.value(), this.now()); return n.includes(',') ? format(this.value(), { ...(this.steps() && this.value().slice(0, 4) !== this.now().slice(0, 4) ? {} : { weekday: 'short' }), day: 'numeric', month: 'short', ...this.year() }) : n; });
  /** Lo que se ve y, si es una palabra, también el día: «Ayer, martes, 15 de diciembre de 2026». */
  readonly long = computed(() => this.short() + (/\d/.test(this.short()) ? '' : `, ${format(this.value(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`));
  off(n: number) { const d = addDays(this.value(), n); return Boolean((this.min() && d < this.min()) || (this.max() && d > this.max())); }
  step(n: number) { this.changed.emit(addDays(this.value(), n)); }
  pick(d: string) { this.open.set(false); this.changed.emit(d); }
}
