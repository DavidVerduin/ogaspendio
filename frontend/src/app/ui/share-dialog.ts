import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { euros } from '@shared/src/format.js';
import { guess, MAX_TITLE } from '@shared/src/ogacount.js';
import { Movement } from '../core/data';
import { OgaGroup, OgaMembers, Ogacount } from '../core/ogacount';
import { Toast } from '../core/toast';

const LAST = 'ogaspendio.grupo';
/** Repartir uno o varios gastos en un grupo de Ogacount. */
@Component({
  selector: 'share-dialog', imports: [RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<dialog #box aria-labelledby="share-title" (cancel)="$event.preventDefault(); close()"><h2 id="share-title">{{ list().length === 1 ? 'Repartir ' + euros(total()) : 'Repartir ' + list().length + ' gastos' }}</h2>
    @if (!list().length) { <p class="muted">Solo se reparten gastos que no estén repartidos ya.</p> }
    @else if (oga.name() === null) { <p>Conecta primero tu cuenta de Ogacount. Solo hay que hacerlo una vez.</p> }
    @else if (error(); as e) { <p class="error" role="alert">{{ e }}</p> }
    @else if (groups(); as gs) { @if (gs.length) {
      @if (skipped()) { <p class="small muted">{{ skipped() === 1 ? 'Uno de los elegidos no se reparte' : skipped() + ' de los elegidos no se reparten' }}: ya lo {{ skipped() === 1 ? 'está' : 'están' }}, o no {{ skipped() === 1 ? 'es un gasto' : 'son gastos' }}.</p> }
      @if (list().length === 1) { <label class="field">Concepto<input [value]="title()" (input)="title.set($any($event.target).value)" [maxLength]="max" autocomplete="off"></label> }
      <label class="field">Grupo<select (change)="choose($any($event.target).value)">@for (g of gs; track g.id) { <option [value]="g.id" [selected]="g.id === group()">{{ g.name }}</option> }</select></label>
      @if (info(); as i) { <div class="who" role="group" aria-label="Entre quiénes">@for (m of i.members; track m.id) { <button type="button" [attr.aria-pressed]="inside().has(m.id)" [disabled]="m.id === i.me" (click)="toggle(m.id)">{{ m.name }}{{ m.id === i.me ? ' (tú)' : '' }}</button> }</div>
        <p role="status">@if (ok()) { Tu parte: <b class="num">{{ euros(mine()) }}</b>@if (list().length > 1) { <span class="muted"> de {{ euros(total()) }}</span> }. <span class="muted">Es lo que contará aquí como gasto tuyo.</span> } @else { Elige con quién se reparte. }</p> } @else { <p class="muted" role="status">Cargando el grupo…</p> }
    } @else { <p>No tienes ningún grupo en euros en el que hayas dicho quién eres. Créalo o entra en él desde Ogacount.</p> } } @else { <p class="muted" role="status">Cargando tus grupos…</p> }
    <footer><button class="btn" type="button" (click)="close()">Cancelar</button>@if (oga.name() === null && list().length) { <a class="btn primary" routerLink="/ogacount">Conectar</a> } @else { <button class="btn primary" type="button" [disabled]="!ok() || busy()" (click)="save()">{{ busy() ? 'Repartiendo…' : 'Repartir' }}</button> }</footer></dialog>`,
  styles: `dialog{margin:auto;width:min(480px,calc(100vw - 1.5rem));max-height:calc(100dvh - 3rem);border:0;border-radius:var(--r);padding:1.2rem;background:var(--surface);color:var(--text);box-shadow:0 20px 60px rgb(0 0 0/.35);overflow-y:auto} dialog[open]{display:grid;gap:1rem} dialog::backdrop{background:rgb(0 0 0/.5)} footer{display:grid;grid-template-columns:1fr 1.5fr;gap:.6rem}
    .who{display:flex;flex-wrap:wrap;gap:.4rem} .who button{min-height:44px;padding:0 1rem;border:1px solid var(--line);border-radius:99px;background:var(--surface);color:var(--muted);font-weight:600} .who [aria-pressed=true]{background:var(--raised);border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent);color:var(--text)} .who button:disabled{opacity:1;cursor:default}`,
})
export class ShareDialog implements OnInit {
  readonly oga = inject(Ogacount); private readonly toast = inject(Toast); private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box');
  readonly moves = input.required<Movement[]>(); readonly closed = output<boolean>(); readonly euros = euros; readonly max = MAX_TITLE;
  readonly groups = signal<OgaGroup[] | null>(null); readonly group = signal(''); readonly info = signal<OgaMembers | null>(null); readonly inside = signal<ReadonlySet<string>>(new Set()); readonly error = signal(''); readonly busy = signal(false); readonly title = signal('');
  /** Los que se van a repartir. Se fijan al abrir: mientras se reparten, dejan de cumplir la condición. */
  readonly list = signal<Movement[]>([]); readonly skipped = computed(() => this.moves().length - this.list().length); readonly total = computed(() => this.list().reduce((a, m) => a + m.amount, 0));
  private readonly chosen = computed(() => this.info()?.members.filter((m) => this.inside().has(m.id)) ?? []);
  readonly ok = computed(() => this.chosen().length > 1 && this.list().length > 0);
  readonly mine = computed(() => this.list().reduce((a, m) => a + guess(m.amount, this.chosen().map((x) => ({ ...x, weight: x.weight || 1 })), this.info()!.me), 0));
  constructor() { effect(() => { const el = this.box().nativeElement; if (!el.open) el.showModal(); }); }
  ngOnInit() { const l = this.moves().filter((m) => this.oga.can(m)); this.list.set(l); if (l.length === 1) this.title.set(this.oga.title(l[0])); if (l.length) void this.load(); }
  private async guard(fn: () => Promise<void>) { this.error.set(''); try { await fn(); } catch (e: any) { this.error.set(e.message); } }
  private load() { return this.guard(async () => { const l = (await this.oga.groups()).filter((g) => g.ready && !g.archived), last = localStorage.getItem(LAST); this.groups.set(l); const g = l.find((x) => x.id === last) ?? l[0]; if (g) await this.open(g.id); }); }
  choose(id: string) { return this.guard(() => this.open(id)); }
  /** Quien tiene coeficiente cero no participa salvo que se le elija. */
  private async open(id: string) { this.group.set(id); this.info.set(null); const i = await this.oga.group(id); if (this.group() !== id) return; this.info.set(i); this.inside.set(new Set(i.members.filter((m) => m.weight || m.id === i.me).map((m) => m.id))); }
  toggle(id: string) { this.inside.update((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }); }
  close() { if (!this.busy()) this.closed.emit(false); }
  async save() {
    if (this.busy()) return; this.busy.set(true); localStorage.setItem(LAST, this.group());
    const r = await this.toast.try(() => this.oga.share(this.group(), this.chosen().map((m) => m.id), this.list(), this.title())); this.busy.set(false);
    if (r) this.toast.show(`${r.count === 1 ? 'Repartido' : `${r.count} gastos repartidos`}. Tu parte: ${euros(r.mine)}`); this.closed.emit(Boolean(r)); // si algo falla, lo que falte sigue en la lista
  }
}
