import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, viewChild } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Look } from './core/look';
import { Toast } from './core/toast';

@Component({
  selector: 'app-root', imports: [RouterOutlet], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<router-outlet/>
    <div #box popover="manual" class="toasts" aria-live="polite">@for (t of toast.items(); track t.id) { <div class="t" [class.bad]="t.bad">{{ t.text }}</div> }</div>`,
  styles: `.toasts{position:fixed;inset:auto auto calc(1rem + env(safe-area-inset-bottom)) 50%;transform:translateX(-50%);margin:0;padding:0;border:0;background:none;color:inherit;gap:.5rem;width:max-content;max-width:calc(100vw - 2rem);pointer-events:none;overflow:visible} .toasts:popover-open{display:grid}
    .t{background:var(--text);color:var(--bg);border-radius:14px;padding:.7rem 1.1rem;font-weight:600;box-shadow:0 8px 30px rgb(0 0 0/.3)} .t.bad{background:var(--out);color:var(--surface)}`,
})
export class App {
  readonly toast = inject(Toast); private readonly look = inject(Look); private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  constructor() {
    // Popover: se vuelve a abrir con cada aviso para quedar por encima de los diálogos modales.
    effect(() => { const n = this.toast.items().length, el = this.box().nativeElement; if (el.matches(':popover-open')) el.hidePopover(); if (n) el.showPopover(); });
  }
}
