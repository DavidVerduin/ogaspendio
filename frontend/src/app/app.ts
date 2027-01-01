import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, Injector, untracked, viewChild } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { Data } from './core/data';
import { Incoming } from './core/incoming';
import { Look } from './core/look';
import { Ogacount } from './core/ogacount';
import { Pwa } from './core/pwa';
import { Toast } from './core/toast';
import { Trail } from './core/trail';
import { Tour } from './tour/tour';
import { TourView } from './tour/tour-view';

@Component({
  selector: 'app-root', imports: [RouterOutlet, TourView], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<router-outlet/><tour-view/>
    <div #box popover="manual" class="toasts" aria-live="polite">@for (t of toast.items(); track t.id) { <div class="t" [class.bad]="t.bad"><span>{{ t.text }}</span>@if (t.action; as a) { <button type="button" (click)="toast.close(t.id); a.run()">{{ a.name }}</button> }</div> }</div>`,
  styles: `.toasts{position:fixed;inset:auto auto calc(150px + var(--bottom)) 50%;transform:translateX(-50%);margin:0;padding:0;border:0;background:none;color:inherit;gap:.5rem;width:max-content;max-width:calc(100vw - 2rem);pointer-events:none;overflow:visible} .toasts:popover-open{display:grid}
    .t{pointer-events:auto;display:flex;align-items:center;gap:1rem;background:var(--text);color:var(--bg);border-radius:14px;padding:.7rem 1.1rem;font-weight:600;box-shadow:0 8px 30px rgb(0 0 0/.3)} .t button{border:0;background:none;color:inherit;font-weight:700;text-decoration:underline;text-underline-offset:3px;min-height:32px} .t.bad{background:var(--out);color:var(--surface)}`,
})
export class App {
  private readonly router = inject(Router);
  readonly toast = inject(Toast); private readonly look = inject(Look); private readonly trail = inject(Trail); private readonly tour = inject(Tour); private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  constructor() {
    void inject(Pwa).start(); inject(Incoming).start();
    // El botón «atrás» de Android pregunta aquí: cierra lo último que se abrió, vuelve a la pantalla anterior o deja la aplicación en segundo plano.
    Object.assign(window, { ogaBack: () => { if (this.tour.id()) { this.tour.close(); return 'hecho'; } const d = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1); if (d) { if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); return 'hecho'; } return /^\/(entrar)?([?#]|$)/.test(this.router.url) ? 'fuera' : 'atras'; } });
    // Tras ponerse al día con el servidor, se trae lo nuevo de Ogacount. Su servicio se crea entonces: antes de entrar no hay de quién.
    const data = inject(Data), injector = inject(Injector); effect(() => { if (data.fresh() && data.ready()) untracked(() => void injector.get(Ogacount).auto()); });
    // Popover: se vuelve a abrir con cada aviso para quedar por encima de los diálogos modales.
    effect(() => { const n = this.toast.items().length, el = this.box().nativeElement; if (el.matches(':popover-open')) el.hidePopover(); if (n) el.showPopover(); });
  }
}
