import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { Icon } from '../ui/icon';
import { Tour } from './tour';

interface Box { x: number; y: number; w: number; h: number; }
const find = (s?: string) => (s ? [...document.querySelectorAll(s)].find((e) => e.getClientRects().length) ?? null : null);
const room = (side: string) => 12 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue(side)) || 0);

/** Oscurece la pantalla salvo el control del que se habla. Solo en los pasos de práctica se puede tocar lo señalado. */
@Component({
  selector: 'tour-view', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush, host: { '(document:keydown.escape)': 'esc($event)' },
  template: `@if (step(); as s) {
    @for (b of walls(); track $index) { <div class="wall" [style.left.px]="b.x" [style.top.px]="b.y" [style.width.px]="b.w" [style.height.px]="b.h"></div> }
    @if (box(); as b) { <div class="hole" [class.try]="s.goal" [style.left.px]="b.x" [style.top.px]="b.y" [style.width.px]="b.w" [style.height.px]="b.h"></div> } @else { <div class="dim"></div> }
    <section #card class="card" role="dialog" [attr.aria-modal]="s.goal ? null : true" aria-labelledby="tour-t" aria-describedby="tour-d" tabindex="-1" [style.left.px]="spot().x" [style.top.px]="spot().y">
      @if (t.i()) { <header><span class="n small muted num"><i aria-hidden="true" [style.--p]="t.i() / total()"></i>{{ t.i() }} de {{ total() }}</span><button class="btn ghost icon" type="button" (click)="t.close()" aria-label="Cerrar el tutorial"><ui-icon name="close"/></button></header> }
      <h2 id="tour-t">{{ s.title }}</h2><p id="tour-d">{{ s.text }}</p>
      @if (s.goal) { <p class="go" role="status" [class.ok]="won()">@if (won()) { <ui-icon name="check"/> }{{ won() ? s.done : 'Pruébalo ahora' }}</p> }
      @if (!t.i()) { <div class="acts"><button class="btn primary" type="button" (click)="t.begin()">Enséñame</button><button class="btn" type="button" (click)="t.close()">Ahora no</button></div><button class="btn ghost" type="button" (click)="t.close(true)">No ofrecer más tutoriales</button> }
      @else { <div class="acts"><button class="btn" type="button" [disabled]="t.i() === 1" (click)="go(-1)">Atrás</button><button class="btn primary" type="button" (click)="go(1)">{{ last() ? 'Terminar' : s.goal && !won() ? 'Saltar' : 'Siguiente' }}</button></div> }</section> }`,
  styles: `:host{position:fixed;inset:0;z-index:20;pointer-events:none;overflow:clip} .wall{position:absolute;pointer-events:auto} .hole{position:absolute;border-radius:16px;box-shadow:0 0 0 3px var(--accent),0 0 0 200vmax rgb(0 0 0/.6);pointer-events:auto;transition:left .2s,top .2s,width .2s,height .2s} .hole.try{pointer-events:none;box-shadow:0 0 0 3px var(--accent),0 0 0 200vmax rgb(0 0 0/.45)} .dim{position:absolute;inset:0;background:rgb(0 0 0/.6)}
    .card{position:absolute;display:grid;gap:.55rem;width:min(340px,calc(100vw - 24px));padding:1rem 1.1rem 1.1rem;border-radius:var(--r);background:var(--surface);box-shadow:inset 0 0 0 1px var(--line),0 16px 48px rgb(0 0 0/.35);pointer-events:auto;outline:none} header{display:flex;align-items:center;justify-content:space-between;margin:-.6rem -.7rem -.5rem 0} h2{font-size:1.25rem} p{margin:0}
    .n{display:flex;align-items:center;gap:.5rem} .n i{width:20px;height:20px;border-radius:50%;background:conic-gradient(var(--accent) calc(var(--p)*1turn),var(--line) 0);mask:radial-gradient(circle,transparent 5.5px,#000 6px)}
    .acts{display:flex;gap:.6rem;margin-top:.3rem} .acts .btn{flex:1} .acts .primary{flex:1.6} .go{display:flex;align-items:center;gap:.5rem;color:var(--accent);font-weight:700} .go.ok{color:var(--in)}`,
})
export class TourView {
  readonly t = inject(Tour); private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  readonly step = computed(() => (this.t.id() ? this.t.steps()[this.t.i()] ?? null : null)); readonly total = computed(() => this.t.steps().length - 1); readonly last = computed(() => this.t.i() === this.total());
  readonly box = signal<Box | null>(null); readonly spot = signal({ x: -999, y: 0 }); readonly won = signal(false);
  private start: unknown; private missing = 0; private dir = 1; private next?: ReturnType<typeof setTimeout>; private back: Element | null = null;
  /** Las cuatro franjas que rodean el hueco. Sin hueco, toda la pantalla. */
  readonly walls = computed<Box[]>(() => { const b = this.box(), M = 9999; return b ? [{ x: 0, y: 0, w: M, h: Math.max(0, b.y) }, { x: 0, y: b.y + b.h, w: M, h: M }, { x: 0, y: b.y, w: Math.max(0, b.x), h: b.h }, { x: b.x + b.w, y: b.y, w: M, h: b.h }] : [{ x: 0, y: 0, w: M, h: M }]; });
  constructor() {
    effect((clean) => {
      const s = this.step(); if (!s) { untracked(() => { if (this.back?.isConnected) (this.back as HTMLElement).focus?.(); this.back = null; this.box.set(null); this.spot.set({ x: -999, y: 0 }); }); return; }
      untracked(() => {
        this.back ??= document.activeElement; this.won.set(false); this.missing = 0; clearTimeout(this.next);
        // Lo de detrás no se alcanza tampoco con el teclado ni con un lector de pantalla, salvo para practicar.
        const behind = [...document.querySelectorAll<HTMLElement>('app-root > :not(router-outlet, tour-view, .toasts)')]; for (const e of behind) e.inert = !s.goal;
        let first = true;
        const tick = () => {
          this.measure(); const el = find(s.at);
          if (first && (el || !s.at)) { first = false; if (el && !el.closest('nav')) el.scrollIntoView({ block: 'center' }); this.start = s.goal?.(); this.measure(); this.card()?.nativeElement.focus({ preventScroll: true }); }
          else if (s.goal && !first && !this.won() && s.goal() !== this.start) { this.won.set(true); const i = this.t.i(); this.next = setTimeout(() => { if (this.t.i() === i && this.step()) this.go(1); }, 2600); }
        };
        const timer = setInterval(tick, 120), now = setTimeout(tick); clean(() => { clearInterval(timer); clearTimeout(now); clearTimeout(this.next); for (const e of behind) e.inert = false; });
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.next));
  }
  go(d: number) { this.dir = d; const i = this.t.i() + d; if (i > this.total()) this.t.close(); else if (i >= 1) this.t.i.set(i); }
  esc(e: Event) { if (this.step()) { e.preventDefault(); this.t.close(); } }
  /** Sigue al control si se mueve, y busca un sitio para la tarjeta que no lo tape. */
  private measure() {
    const s = this.step(), c = this.card()?.nativeElement; if (!s || !c) return;
    const el = find(s.at), W = innerWidth, H = innerHeight, w = c.offsetWidth, h = c.offsetHeight, g = 14, m = 12, top = room('--top'), end = H - room('--bottom');
    if (s.at && !el) { if (++this.missing > 12) this.go(this.t.i() === 1 ? 1 : this.dir); return; } // ya no está: al siguiente
    this.missing = 0; const r = el?.getBoundingClientRect(), p = 6;
    const x0 = r ? Math.max(3, r.left - p) : 0, y0 = r ? Math.max(3, r.top - p) : 0, b = r ? { x: x0, y: y0, w: Math.min(W - 3, r.right + p) - x0, h: Math.min(H - 3, r.bottom + p) - y0 } : null;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi)), cx = b ? clamp(b.x + b.w / 2 - w / 2, m, W - w - m) : 0, cy = b ? clamp(b.y + b.h / 2 - h / 2, top, end - h) : 0;
    const at = !b ? { x: (W - w) / 2, y: (H - h) / 2 } : b.y + b.h + g + h <= end ? { x: cx, y: b.y + b.h + g } : b.y - g - h >= top ? { x: cx, y: b.y - g - h } : b.x - g - w >= m ? { x: b.x - g - w, y: cy } : b.x + b.w + g + w <= W - m ? { x: b.x + b.w + g, y: cy } : { x: cx, y: Math.max(top, b.y + b.h - h - g) };
    const same = (a: object | null, z: object | null) => JSON.stringify(a) === JSON.stringify(z); if (!same(b, this.box())) this.box.set(b); if (!same(at, this.spot())) this.spot.set(at);
  }
}
