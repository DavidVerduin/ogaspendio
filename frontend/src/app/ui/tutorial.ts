import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Data } from '../core/data';
import { Toast } from '../core/toast';
import { ColorIcon } from './color-icon';
import { Icon } from './icon';

const STEPS = [
  { title: 'Apunta en tres pasos', text: 'Toca «Gasto», escribe el importe y elige un tag. Al elegirlo, se guarda.' },
  { title: 'Todo se puede deshacer', text: 'Al momento, con «Deshacer», o más tarde en Ajustes, en el histórico de cambios.' },
  { title: 'También sin conexión', text: 'Se guarda en tu dispositivo y se envía solo cuando vuelve la red.' },
];

/** Lo imprescindible, la primera vez. Se anota en la cuenta: no vuelve a salir en ningún dispositivo. */
@Component({
  selector: 'ui-tutorial', imports: [Icon, ColorIcon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (open()) { <dialog #box aria-labelledby="tutorial" (cancel)="$event.preventDefault(); end()" (touchstart)="$event.stopPropagation()">
    <header><span class="small muted">{{ n() + 1 }} de {{ steps.length }}</span>@if (!last()) { <button class="btn ghost" type="button" (click)="end()">Saltar</button> }</header>
    <div class="pic" aria-hidden="true">@switch (n()) {
      @case (0) { <span class="pill out"><ui-icon name="minus"/>Gasto</span><ui-icon name="next"/><b class="num">12,50 €</b><ui-icon name="next"/><color-icon icon="utensils" color="#e8703a"/> }
      @case (1) { <span class="pill toast">Gasto guardado <u>Deshacer</u></span> }
      @case (2) { <span class="net warn"><ui-icon name="offline"/>1 pendiente</span><ui-icon name="next"/><span class="net"><ui-icon name="cloud"/>Al día</span> } }</div>
    <div class="say" aria-live="polite"><h2 id="tutorial">{{ steps[n()].title }}</h2><p>{{ steps[n()].text }}</p></div>
    <button class="btn primary" type="button" autofocus (click)="next()">{{ last() ? 'Empezar' : 'Siguiente' }}</button></dialog> }`,
  styles: `dialog{margin:auto;width:min(380px,calc(100vw - 2rem));border:0;border-radius:var(--r);padding:.8rem 1.2rem 1.2rem;background:var(--surface);color:var(--text);box-shadow:0 20px 60px rgb(0 0 0/.35)} dialog[open]{display:grid;gap:1rem} dialog::backdrop{background:rgb(0 0 0/.5)}
    header{display:flex;justify-content:space-between;align-items:center;min-height:48px} header .btn{margin-right:-.9rem}
    .pic{display:flex;align-items:center;justify-content:center;gap:.5em;height:112px;font-size:clamp(.75rem,4.1vw,1rem);border-radius:14px;background:var(--raised)} .pic>ui-icon{color:var(--muted)} .pic b{font-size:1.25em;white-space:nowrap} .pic color-icon{width:2.75em;height:2.75em} .pill{display:flex;align-items:center;gap:.4em;border-radius:14px;padding:.6em .9em;font-weight:700;white-space:nowrap} .pill.out{background:var(--out);color:var(--surface)} .pill.toast{background:var(--text);color:var(--bg);gap:1em} .net{display:flex;align-items:center;gap:.4em;font-weight:600;white-space:nowrap} .net.warn{color:var(--warn)}
    .say{display:grid;gap:.4rem;align-content:start;min-height:5.6rem}`,
})
export class Tutorial {
  private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly box = viewChild<ElementRef<HTMLDialogElement>>('box');
  readonly steps = STEPS; readonly n = signal(0); readonly last = computed(() => this.n() === STEPS.length - 1); readonly open = signal(false); private done = false;
  constructor() {
    // Se decide con los datos al día: a mitad de la primera sincronización aún no se sabe si la cuenta es nueva.
    effect(() => { const d = this.data; if (d.prefs().tutorial) this.open.set(false); else if (!this.done && d.ready() && d.state() === 'ok' && !d.movements().length) this.open.set(true); });
    effect(() => { const el = this.box()?.nativeElement; if (el && !el.open) el.showModal(); });
  }
  next() { if (this.last()) this.end(); else this.n.update((n) => n + 1); }
  end() { this.done = true; this.open.set(false); void this.toast.try(() => this.data.tutorialSeen()); }
}
