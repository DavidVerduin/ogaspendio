import { ChangeDetectionStrategy, Component, output, signal } from '@angular/core';
import { Icon } from './icon';

const LIMIT = 96;
/** Deslizar a la izquierda para borrar, sin preguntar: siempre se puede deshacer. Con teclado, la tecla Suprimir. */
@Component({
  selector: 'swipe-row', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(pointerdown)': 'down($event)', '(pointermove)': 'move($event)', '(pointerup)': 'up()', '(pointercancel)': 'reset()', '(click)': 'click($event)', '(keydown.delete)': 'gone.emit()' },
  template: `<div class="under" aria-hidden="true" [class.go]="x() <= -limit" [hidden]="!x()"><ui-icon name="trash"/>{{ x() <= -limit ? 'Soltar para borrar' : 'Borrar' }}</div><div class="top" [class.still]="!on" [style.transform]="x() ? 'translateX(' + x() + 'px)' : null"><ng-content/></div>`,
  styles: `:host{display:block;position:relative;overflow:hidden;touch-action:pan-y} .top{background:var(--surface);position:relative} .still{transition:transform .18s} .under{position:absolute;inset:0;display:flex;align-items:center;justify-content:flex-end;gap:.5rem;padding:0 1rem;font-weight:700;color:var(--out);background:var(--raised)} .under[hidden]{display:none} .go{background:var(--out);color:var(--surface)}`,
})
export class SwipeRow {
  readonly gone = output<void>(); readonly x = signal(0); readonly limit = LIMIT; on = false;
  private from: { x: number; y: number } | null = null; private moved = false;
  down(e: PointerEvent) { this.moved = false; if (e.pointerType !== 'mouse') this.from = { x: e.clientX, y: e.clientY }; }
  move(e: PointerEvent) {
    if (!this.from) return; const dx = e.clientX - this.from.x, dy = e.clientY - this.from.y;
    if (!this.on) { if (Math.abs(dy) > 10) { this.from = null; return; } if (dx > -10) return; this.on = this.moved = true; }
    this.x.set(Math.min(0, dx));
  }
  up() { const go = this.on && this.x() <= -LIMIT; this.reset(); if (go) this.gone.emit(); }
  reset() { this.from = null; this.on = false; this.x.set(0); }
  /** Al soltar tras deslizar, el navegador puede lanzar un toque: no debe abrir el movimiento. */
  click(e: Event) { if (this.moved) { e.preventDefault(); e.stopPropagation(); this.moved = false; } }
}
