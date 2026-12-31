import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { format, today } from '@shared/src/dates.js';
import { signed } from '@shared/src/format.js';
import { tagsOf } from '@shared/src/stats.js';
import { createSuggester, pilesOf, retag } from '@shared/src/suggest.js';
import { Data } from '../core/data';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { SyncBadge } from '../ui/sync-badge';
import { flip, TagPicker } from '../ui/tag-picker';
import { Topbar } from '../ui/topbar';

/** Etiquetar deprisa: sale un movimiento, o varios con la misma nota, se toca un tag y sale el siguiente. Con `tag` se repasan los que ya lo llevan, para cambiárselo. */
@Component({
  selector: 'page-label', imports: [Topbar, SyncBadge, TagPicker, RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar [heading]="old() ? 'Repasar ' + old()!.name : 'Etiquetar'" back="/movimientos"><sync-badge/></ui-topbar><main class="page">
    @if (pile() || last()) { <div class="state"><p role="status">@if (left().length; as n) { <span class="muted">{{ n === 1 ? 'Queda 1 movimiento' : 'Quedan ' + n + ' movimientos' }}</span> } @if (last()) { <b class="ell">{{ last() }}</b> }</p>@if (last()) { <button class="btn ghost" type="button" (click)="undoLast()">Deshacer</button> }</div> }
    @if (pile(); as p) {
      <section class="panel now" aria-label="Qué se etiqueta"><b class="note">{{ p.note || 'Sin nota' }}</b><b class="num" [class.in]="p.type === 'income'">{{ signed(p.type === 'income' ? p.amount : -p.amount) }}</b><small class="muted">{{ about() }}</small>
        @if (p.moves.length > 1) { <button class="btn ghost" type="button" (click)="split(p.key)">Ver uno a uno</button> }</section>
      @if (ideas().length) { <section class="panel"><h2>Sugeridos</h2><tag-picker class="big" [kind]="p.type" label="Sugeridos" [only]="ideas()" [picked]="picked()" (tapped)="tap($event)"/></section> }
      <section class="panel"><h2>Todos</h2><tag-picker [kind]="p.type" label="Todos" [picked]="picked()" (tapped)="tap($event)"/></section>
      <div class="foot"><button class="btn" type="button" (click)="skip()">{{ old() ? 'Dejar así' : 'Saltar' }}</button>@if (many()) { <button class="btn primary" type="button" [disabled]="!picked().length" (click)="assign(picked())">Guardar</button> } @else { <button class="btn" type="button" (click)="many.set(true)">Poner varios</button> }</div>
    } @else { <section class="panel done"><h2>{{ passed().size ? 'No queda nada más por ver' : old() ? 'Nada que repasar' : 'Todo tiene tags' }}</h2>@if (passed().size && !old()) { <p class="muted">Has saltado {{ passed().size }} {{ passed().size === 1 ? 'movimiento' : 'movimientos' }}.</p><button class="btn" type="button" (click)="again()">Volver a verlos</button> }<a class="btn primary" routerLink="/movimientos">Ir a movimientos</a></section> }</main>`,
  styles: `/* Aquí y no en un aviso flotante, que taparía los tags justo al ir deprisa. */ .state{display:flex;align-items:center;gap:.8rem;min-height:44px} .state p{flex:1;min-width:0;display:grid} .now{justify-items:center;text-align:center;gap:.3rem} .note{font-size:1.15rem;overflow-wrap:anywhere} .now .num{font-size:2rem} .in{color:var(--in)} small{font-size:.88rem} .foot{position:sticky;bottom:calc(76px + env(safe-area-inset-bottom));display:grid;grid-template-columns:1fr 1fr;gap:.6rem;padding:.6rem 0;background:var(--bg)} .done{justify-items:center;text-align:center} @media(min-width:960px){.foot{bottom:0}}`,
})
export class LabelPage {
  private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly undo = inject(Undo); readonly signed = signed;
  readonly tag = input<string>(); readonly many = signal(false); readonly picked = signal<string[]>([]); /** Lo último que se ha etiquetado. */ readonly last = signal(''); private busy = false;
  /** Lo que se deja como está: no vuelve a salir en esta visita. */
  readonly passed = signal(new Set<string>()); private readonly apart = signal(new Set<string>());
  readonly old = computed(() => this.data.tags().find((t) => t.id === this.tag()) ?? null);
  readonly left = computed(() => { const o = this.old(), p = this.passed(); return (o ? this.data.movements().filter((m) => tagsOf(m).includes(o.id)) : this.data.untagged()).filter((m) => !p.has(m.id)); });
  readonly pile = computed(() => pilesOf(this.left(), this.apart())[0] ?? null);
  private readonly suggest = computed(() => createSuggester(this.data.movements()));
  readonly ideas = computed(() => { const p = this.pile(), live = new Set(this.data.tags().filter((t) => !t.archived && t.id !== this.old()?.id).map((t) => t.id)); return p ? this.suggest()(p.type, p.note, 40).filter((id) => live.has(id)).slice(0, 4) : []; });
  readonly about = computed(() => {
    const l = this.pile()!.moves, year = today().slice(0, 4), day = (d: string) => format(d, { day: 'numeric', month: 'short', ...(d.startsWith(year) ? {} : { year: 'numeric' }) }), first = l[l.length - 1].date, last = l[0].date;
    return l.length === 1 ? `${day(last)} · ${this.data.accounts().find((a) => a.id === l[0].account)?.name ?? '(cuenta borrada)'}` : `${l.length} movimientos con esta nota, ${first === last ? `el ${day(last)}` : `del ${day(first)} al ${day(last)}`}`;
  });
  tap(id: string) { if (this.many()) this.picked.update((l) => flip(l, id)); else void this.assign([id]); }
  split(key: string) { this.apart.update((s) => new Set(s).add(key)); }
  skip() { this.pass(); this.next(); }
  undoLast() { this.last.set(''); void this.undo.undo(); }
  again() { this.passed.set(new Set()); }
  private pass() { const ids = this.pile()!.moves.map((m) => m.id); this.passed.update((s) => new Set([...s, ...ids])); }
  private next() { this.many.set(false); this.picked.set([]); }
  async assign(ids: string[]) {
    const p = this.pile(), o = this.old(); if (!p || this.busy) return; this.busy = true; // un doble toque no etiqueta también el siguiente
    const live = new Set(this.data.tags().map((t) => t.id)), gone = p.moves.flatMap(tagsOf).filter((id) => !live.has(id) || (id === o?.id && !ids.includes(id))); // también los de tags borrados
    const changes = retag(p.moves, ids, gone), names = ids.map((id) => this.data.get(id)?.name).join(', ');
    const ok = await this.toast.try(async () => { if (changes.length) await this.data.run(changes); return true; }); this.busy = false; if (!ok) return;
    if (o && ids.includes(o.id)) this.pass();
    if (changes.length) this.last.set(`${names}: ${changes.length} ${changes.length === 1 ? 'movimiento' : 'movimientos'}`); this.next();
  }
}
