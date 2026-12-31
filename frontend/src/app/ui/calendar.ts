import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { monthAt, monthsAt, rowOf, sameDay, scaleOf, spentBy, stripOf, weekOf } from '@shared/src/calendar.js';
import { addDays, format } from '@shared/src/dates.js';
import { euros } from '@shared/src/format.js';
import { periodOf, shiftPeriod } from '@shared/src/stats.js';
import { Data } from '../core/data';
import { Period } from '../core/period';
import { Icon } from './icon';

/** Alto de una semana y cuántas se pintan de más por arriba y por abajo. */
const ROW = 50, SPARE = 8, STEP = 4;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * Calendario en una sola tira: las semanas van seguidas y se cambia de mes desplazando. La frontera entre meses es un escalón, y el nombre acompaña en el margen.
 * Detrás de cada día, una burbuja con lo que se gastó: sirve para reconocerlo. Tocar el nombre del mes aleja la vista a los años.
 * Solo existen las semanas que se ven y unas pocas más, así que da igual cuántos años haya.
 */
@Component({
  selector: 'ui-calendar', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<dialog #box aria-labelledby="cal-title" (cancel)="$event.preventDefault(); closed.emit()" (click)="$event.target === box && closed.emit()" (touchstart)="$event.stopPropagation()" (touchend)="$event.stopPropagation()"><div class="in">
    <header><button class="title" type="button" [attr.aria-expanded]="far()" (click)="zoom()"><span id="cal-title" class="sr">{{ label() }}</span><b aria-live="polite">{{ far() ? 'Elige un mes' : monthName() }}</b><ui-icon [name]="far() ? 'up' : 'down'"/>@if (!far() && spent(); as s) { <small>{{ s }}</small> }</button>
      @if (away() && !far()) { <button class="btn ghost" type="button" (click)="jump(now, true)">Hoy</button> }<button class="btn ghost icon" type="button" (click)="closed.emit()" aria-label="Cerrar calendario"><ui-icon name="close"/></button></header>
    @if (far()) { <div class="years" #years>@for (y of all(); track y.year) { <section [attr.aria-label]="y.year"><h3>{{ y.year }}</h3><div class="ms">@for (m of y.months; track m.from) { <button type="button" [disabled]="m.off" [class.on]="m.on" [attr.aria-current]="m.on ? 'date' : null" (click)="open(m.from)"><i [style.height.%]="m.size * 100"></i><span aria-hidden="true">{{ m.short }}</span><span class="sr">{{ m.name }}</span></button> }</div></section> }</div> }
    @else { <div class="names" aria-hidden="true">@for (d of names; track $index) { <span>{{ d }}</span> }</div>
      <div class="tape" #tape role="grid" [attr.aria-label]="label()" (scroll)="scrolled()" (keydown)="key($event)"><div class="all" role="presentation" [style.height.px]="strip().rows * ${ROW}">
        @for (m of months(); track m.month) { <div class="m" aria-hidden="true" [style.top.px]="m.row * ${ROW}" [style.height.px]="m.rows * ${ROW}"><span>{{ m.name }}</span></div> }
        @for (w of weeks(); track w.row) { <div class="w" role="row" [style.top.px]="w.row * ${ROW}">@for (d of w.days; track d.date) {
          <button type="button" role="gridcell" [attr.data-day]="d.date" [class]="d.look" [class.on]="d.date === value()" [disabled]="d.off" [tabindex]="d.date === cursor() ? 0 : -1" [attr.aria-selected]="d.date === value()" [attr.aria-current]="d.date === now ? 'date' : null" [attr.aria-label]="d.name" (click)="picked.emit(d.date)">@if (d.size) { <i [style.--s]="d.size"></i> }<span>{{ d.n }}</span></button> }</div> }</div></div> }
    @if (optional() && value()) { <button class="btn" type="button" (click)="picked.emit('')">Quitar la fecha</button> }</div></dialog>`,
  styles: `dialog{margin:auto auto 0;width:100%;max-width:460px;max-height:none;border:0;padding:0;border-radius:28px 28px 0 0;background:var(--surface);color:var(--text);box-shadow:0 -10px 50px rgb(0 0 0/.3);animation:up .22s ease-out} dialog::backdrop{background:rgb(0 0 0/.5)} @keyframes up{from{transform:translateY(40px);opacity:0}} .in{display:grid;gap:.4rem;padding:.7rem .8rem calc(.9rem + env(safe-area-inset-bottom))}
    header{display:flex;align-items:center} .title{flex:1;min-width:0;display:grid;grid-template-columns:auto 1fr;align-items:center;column-gap:.3rem;border:0;background:none;text-align:left;min-height:52px;padding:0 .5rem;border-radius:14px} .title b{font:700 1.45rem/1.1 var(--display);letter-spacing:-.02em} .title small{grid-column:1/-1;color:var(--muted);font-size:.84rem} .title ui-icon{color:var(--accent)}
    .names,.w{display:grid;grid-template-columns:30px repeat(7,1fr)} .names{font-size:.75rem;font-weight:600;color:var(--muted);text-align:center} .names span:first-child{grid-column:2}
    .tape{height:calc(6.45 * ${ROW}px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;border-radius:18px;mask:linear-gradient(transparent,#000 26px,#000 calc(100% - 26px),transparent)} .all{position:relative} .w{position:absolute;left:0;right:0;height:${ROW}px}
    .m{position:absolute;left:0;width:30px} .m span{position:sticky;top:34px;display:block;writing-mode:vertical-rl;rotate:180deg;margin:12px 0 12px 4px;font:700 .82rem var(--display);letter-spacing:.06em;text-transform:uppercase;color:var(--accent);white-space:nowrap}
    .w button{position:relative;display:grid;place-items:center;border:0;padding:0;background:none;font:600 1rem var(--display);font-variant-numeric:tabular-nums} .w button:first-child{grid-column:2} .w .odd{background:color-mix(in srgb,var(--raised) 60%,transparent)} .w .top{box-shadow:inset 0 2px var(--muted)} .w .side{box-shadow:inset 2px 0 var(--muted)} .w .top.side{box-shadow:inset 2px 2px var(--muted)} .w .later{font-weight:500;color:var(--muted)}
    .w span{position:relative} .w i{position:absolute;inset:0;margin:auto;width:calc(14px + 30px * var(--s));aspect-ratio:1;height:auto;border-radius:50%;background:color-mix(in srgb,var(--out) 24%,transparent)} .w [aria-current] span{display:grid;place-items:center;width:32px;height:32px;border-radius:11px;outline:2px solid var(--accent)}
    .w .on::before{content:'';position:absolute;inset:0;margin:auto;width:44px;height:44px;border-radius:15px;background:var(--accent)} .w .on i{display:none} .w .on{color:var(--accent-ink);font-weight:700} .w .on[aria-current] span{outline-color:var(--accent-ink)} .w button:disabled{color:var(--muted);opacity:.4;cursor:default} .w :focus-visible{outline-offset:-3px;border-radius:14px} @media(hover:hover){.w button:not(:disabled,.on):hover{border-radius:14px;background:var(--raised)}}
    .years{height:calc(6.45 * ${ROW}px + 19px);overflow-y:auto;overscroll-behavior:contain;display:grid;gap:1.1rem;align-content:start;padding:.2rem .4rem 1rem} h3{font-size:1.5rem;color:var(--accent)} .ms{display:grid;grid-template-columns:repeat(6,1fr);gap:.35rem;margin-top:.4rem} .ms button{position:relative;overflow:hidden;min-height:58px;border:0;border-radius:14px;background:var(--raised);font-weight:600;font-size:.86rem;display:grid;align-content:end;padding-bottom:.4rem} .ms i{position:absolute;inset:auto 0 0;background:color-mix(in srgb,var(--out) 24%,transparent)} .ms span{position:relative} .ms .on{outline:2px solid var(--accent);outline-offset:-2px} .ms button:disabled{opacity:.4;cursor:default}
    @media(min-width:600px){dialog{margin:auto;border-radius:28px}}`,
})
export class Calendar implements OnInit {
  private readonly data = inject(Data); private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box'); private readonly tape = viewChild<ElementRef<HTMLElement>>('tape'); private readonly years = viewChild<ElementRef<HTMLElement>>('years');
  readonly value = input(''); readonly min = input(''); readonly max = input(''); readonly label = input('Fecha'); /** Se puede dejar sin fecha. */ readonly optional = input(false);
  /** Cadena vacía: sin fecha. */ readonly picked = output<string>(); readonly closed = output<void>();
  readonly now = inject(Period).now(); readonly names = ['L', 'M', 'X', 'J', 'V', 'S', 'D']; readonly far = signal(false);
  /** Primera semana que se pinta, de `STEP` en `STEP`, y la que está hacia la mitad, que da nombre a la cabecera. */
  private readonly first = signal(0); private readonly middle = signal(0); private readonly look = signal({ from: 0, to: 0 });
  /** Por dónde va el teclado. */
  readonly cursor = signal('');

  readonly strip = computed(() => {
    const l = this.data.movements(), oldest = l.reduce((a, m) => (m.date < a ? m.date : a), this.now), days = [oldest, this.value(), this.min(), this.max()].filter(Boolean).sort();
    return stripOf(`${days[0].slice(0, 4)}-01-01`, `${Math.max(Number(this.now.slice(0, 4)) + 2, Number(days[days.length - 1].slice(0, 4)))}-12-31`);
  });
  private readonly byDay = computed(() => spentBy(this.data.movements(), 10)); private readonly byMonth = computed(() => spentBy(this.data.movements(), 7));
  private off(d: string) { return Boolean((this.min() && d < this.min()) || (this.max() && d > this.max())); }
  private readonly last = computed(() => Math.min(this.strip().rows - 1, this.first() + 7 + 2 * SPARE));
  readonly weeks = computed(() => {
    const s = this.strip(), spent = this.byDay(), size = this.sizes();
    return Array.from({ length: this.last() - this.first() + 1 }, (_, i) => { const row = this.first() + i; return { row, days: weekOf(s, row).map((date) => {
      const n = Number(date.slice(8)), paid = spent.get(date) ?? 0;
      return { date, n, off: this.off(date), size: size(paid), name: `${format(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${paid ? `, ${euros(paid)} gastados` : ''}`, look: `${Number(date.slice(5, 7)) % 2 ? 'odd' : ''}${n <= 7 ? ' top' : ''}${n === 1 && new Date(date).getUTCDay() !== 1 ? ' side' : ''}${date > this.now ? ' later' : ''}` };
    }) }; });
  });
  private readonly sizes = computed(() => scaleOf(this.byDay().values()));
  readonly months = computed(() => monthsAt(this.strip(), this.first(), this.last()).map((m) => ({ ...m, name: format(m.month, { month: 'long' }) })));
  private readonly month = computed(() => monthAt(this.strip(), this.middle()));
  readonly monthName = computed(() => `${cap(format(this.month(), { month: 'long' }))} ${this.month().slice(0, 4)}`);
  readonly spent = computed(() => { const n = this.byMonth().get(this.month().slice(0, 7)); return n ? `${euros(n)} gastados` : ''; });
  readonly away = computed(() => { const r = rowOf(this.strip(), this.now), l = this.look(); return !this.off(this.now) && (r < l.from || r > l.to); });
  readonly all = computed(() => {
    const s = this.strip(), size = scaleOf(this.byMonth().values()), from = Number(addDays(s.start, 6).slice(0, 4)), to = Number(monthAt(s, s.rows - 1).slice(0, 4));
    return Array.from({ length: to - from + 1 }, (_, i) => ({ year: from + i, months: Array.from({ length: 12 }, (_, k) => { const d = shiftPeriod('mes', `${String(from + i).padStart(4, '0')}-01-01`, k), p = periodOf('mes', d); return { from: d, on: d === this.month(), short: format(d, { month: 'short' }).replace('.', ''), name: format(d, { month: 'long', year: 'numeric' }), size: size(this.byMonth().get(d.slice(0, 7)) ?? 0), off: Boolean((this.min() && p.to < this.min()) || (this.max() && p.from > this.max())) }; }) }));
  });

  ngOnInit() { const at = this.value() || (this.off(this.now) ? this.min() || this.max() : this.now); this.cursor.set(at); this.show(at); requestAnimationFrame(() => { this.box().nativeElement.showModal(); this.place(at); this.focus(); }); }
  /** Pinta las semanas de alrededor de un día. */
  private show(d: string) { const r = rowOf(this.strip(), d); this.first.set(Math.max(0, Math.floor((r - SPARE) / STEP) * STEP)); this.middle.set(r); }
  /** Lo normal es apuntar algo de hoy o de antes: ese día queda abajo y se ven las semanas anteriores. Si no se puede ir hacia atrás, queda arriba. */
  private place(d: string, smooth = false) {
    const t = this.tape()?.nativeElement; if (!t) return; const r = rowOf(this.strip(), d), room = this.min() && d.slice(0, 7) <= this.min().slice(0, 7) ? 1.2 : 4.2; t.scrollTo({ top: (r - room) * ROW, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' }); this.scrolled();
  }
  scrolled() { const t = this.tape()?.nativeElement; if (!t) return; const top = t.scrollTop / ROW, h = t.clientHeight / ROW; this.first.set(Math.max(0, Math.floor((top - SPARE) / STEP) * STEP)); this.middle.set(Math.max(0, Math.min(this.strip().rows - 1, Math.floor(top + h / 2)))); this.look.set({ from: Math.ceil(top), to: Math.floor(top + h) - 1 }); }
  private focus() { setTimeout(() => this.tape()?.nativeElement.querySelector<HTMLElement>(`[data-day="${this.cursor()}"]`)?.focus({ preventScroll: true })); }
  jump(d: string, smooth = false) { this.cursor.set(d); this.place(d, smooth); }
  zoom() { const d = this.month(); this.far.update((v) => !v); requestAnimationFrame(() => { if (this.far()) this.years()?.nativeElement.querySelector('.on')?.scrollIntoView({ block: 'center' }); else this.place(d); }); }
  /** Desde los años, al mes elegido. El teclado sigue en su primer día que se pueda elegir. */
  open(from: string) { this.far.set(false); const to = periodOf('mes', from).to, d = this.min() > from ? this.min() : from; this.cursor.set(d); this.show(d); requestAnimationFrame(() => { this.place(this.min() > from ? d : to); this.focus(); }); }
  key(e: KeyboardEvent) {
    const c = this.cursor(), week = (new Date(c).getUTCDay() + 6) % 7, to = ({ ArrowLeft: () => addDays(c, -1), ArrowRight: () => addDays(c, 1), ArrowUp: () => addDays(c, -7), ArrowDown: () => addDays(c, 7), Home: () => addDays(c, -week), End: () => addDays(c, 6 - week), PageUp: () => sameDay(c, e.shiftKey ? -12 : -1), PageDown: () => sameDay(c, e.shiftKey ? 12 : 1) } as Record<string, () => string>)[e.key]?.(); if (!to) return;
    e.preventDefault(); const s = this.strip(), r = rowOf(s, to); if (this.off(to) || r < 0 || r >= s.rows) return; this.cursor.set(to); const l = this.look(); if (r < l.from || r > l.to) this.place(to); this.focus();
  }
}
