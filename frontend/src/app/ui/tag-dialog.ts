import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { retag, shareOf } from '@shared/src/suggest.js';
import { Data, Movement } from '../core/data';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { TagPicker } from './tag-picker';

/** Poner y quitar tags a varios movimientos a la vez. Solo cambia lo que se toca: el resto de sus tags se conserva. */
@Component({
  selector: 'tag-dialog', imports: [TagPicker], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<dialog #box aria-labelledby="tags-title" (cancel)="$event.preventDefault(); closed.emit(false)"><h2 id="tags-title">Tags de {{ moves().length }} {{ moves().length === 1 ? 'movimiento' : 'movimientos' }}</h2>
    @for (k of kinds(); track k.id) { @if (kinds().length > 1) { <h3>{{ k.name }}</h3> } <tag-picker [kind]="k.id" [label]="k.name" [picked]="k.all" [some]="k.some" (tapped)="tap($event, k.all)"/> } @empty { <p class="muted">Los traspasos entre cuentas no llevan tags.</p> }
    <footer><button class="btn" type="button" (click)="closed.emit(false)">Cancelar</button><button class="btn primary" type="button" [disabled]="!want().size || busy()" (click)="save()">Guardar</button></footer></dialog>`,
  styles: `dialog{margin:auto;width:min(560px,calc(100vw - 1.5rem));max-height:calc(100dvh - 3rem);border:0;border-radius:var(--r);padding:1.2rem;background:var(--surface);color:var(--text);box-shadow:0 20px 60px rgb(0 0 0/.35);overflow-y:auto} dialog[open]{display:grid;gap:1rem} dialog::backdrop{background:rgb(0 0 0/.5)} footer{display:grid;grid-template-columns:1fr 1.5fr;gap:.6rem;position:sticky;bottom:-1.2rem;background:var(--surface);padding:.6rem 0}`,
})
export class TagDialog {
  private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly undo = inject(Undo); private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box');
  readonly moves = input.required<Movement[]>(); readonly closed = output<boolean>(); readonly busy = signal(false);
  /** Lo que se ha tocado: ponerlo a todos o quitárselo a todos. */
  readonly want = signal(new Map<string, boolean>());
  readonly kinds = computed(() => [{ id: 'expense', name: 'Gastos' }, { id: 'income', name: 'Ingresos' }].flatMap((k) => {
    const l = this.moves().filter((m) => m.type === k.id), w = this.want(); if (!l.length) return [];
    const of = this.data.tags().filter((t) => t.kind === k.id).map((t) => ({ id: t.id, now: w.has(t.id) ? (w.get(t.id) ? 'all' : 'none') : shareOf(l, t.id) }));
    return [{ ...k, moves: l, all: of.filter((t) => t.now === 'all').map((t) => t.id), some: of.filter((t) => t.now === 'some').map((t) => t.id) }];
  }));
  constructor() { effect(() => { const el = this.box().nativeElement; if (!el.open) el.showModal(); }); }
  tap(id: string, all: string[]) { this.want.update((w) => new Map(w).set(id, !all.includes(id))); }
  async save() {
    const [add, remove] = [true, false].map((v) => [...this.want()].filter(([, x]) => x === v).map(([id]) => id)), kindOf = new Map<string, string>(this.data.tags().map((t) => [t.id, t.kind]));
    const changes = this.kinds().flatMap((k) => { const mine = (l: string[]) => l.filter((id) => kindOf.get(id) === k.id); return retag(k.moves, mine(add), mine(remove)); }); if (this.busy()) return; this.busy.set(true);
    const ok = await this.toast.try(async () => { if (changes.length) await this.data.run(changes); return true; }); this.busy.set(false);
    if (ok) { if (changes.length) this.undo.done(changes.length === 1 ? 'Tags cambiados' : `Tags cambiados en ${changes.length} movimientos`); this.closed.emit(true); }
  }
}
