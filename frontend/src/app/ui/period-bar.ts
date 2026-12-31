import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Period } from '../core/period';
import { Icon } from './icon';

/** Elegir día, semana, mes o año, y moverse. En el móvil también se desliza (lo escucha la pantalla). */
@Component({
  selector: 'period-bar', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="seg" role="radiogroup" aria-label="Periodo">@for (k of kinds; track k.id) { <button type="button" role="radio" [attr.aria-checked]="p.kind() === k.id" (click)="p.set(k.id)">{{ k.name }}</button> }</div>
    <div class="move"><button class="btn ghost icon" type="button" (click)="p.move(-1)" aria-label="Periodo anterior"><ui-icon name="prev"/></button><h2 aria-live="polite">{{ p.name() }}</h2><button class="btn ghost icon" type="button" (click)="p.move(1)" aria-label="Periodo siguiente"><ui-icon name="next"/></button></div>
    @if (!p.current()) { <button class="today" type="button" (click)="p.reset()">Volver a hoy</button> }`,
  styles: `:host{display:grid;gap:.3rem;justify-items:center} .seg{display:flex;width:100%;max-width:420px;background:var(--raised);border-radius:99px;padding:4px} .seg button{flex:1;border:0;background:none;border-radius:99px;min-height:40px;font-weight:600;color:var(--muted)} .seg [aria-checked=true]{background:var(--surface);color:var(--text);box-shadow:var(--shadow)}
    .move{display:flex;align-items:center;justify-content:space-between;width:100%;max-width:420px} h2{font-size:1.5rem;text-align:center} .today{border:0;background:none;color:var(--accent);font-weight:600;min-height:32px;padding:0 1rem;margin-top:-.4rem}`,
})
export class PeriodBar { readonly p = inject(Period); readonly kinds = [{ id: 'dia', name: 'Día' }, { id: 'semana', name: 'Semana' }, { id: 'mes', name: 'Mes' }, { id: 'anio', name: 'Año' }] as const; }
