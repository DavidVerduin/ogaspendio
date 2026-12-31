import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { signed } from '@shared/src/format.js';
import { matcher } from '@shared/src/search.js';
import { effectOn, tagsOf, totals, within } from '@shared/src/stats.js';
import { Data } from '../core/data';
import { Ogacount } from '../core/ogacount';
import { Period } from '../core/period';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { Actions } from '../ui/actions';
import { Icon } from '../ui/icon';
import { MoveList } from '../ui/move-list';
import { PeriodBar } from '../ui/period-bar';
import { ShareDialog } from '../ui/share-dialog';
import { SyncBadge } from '../ui/sync-badge';
import { TagDialog } from '../ui/tag-dialog';
import { TagNotice } from '../ui/tag-notice';
import { Topbar } from '../ui/topbar';

/** Todos los movimientos. Al buscar se mira en todas las fechas; si no, en el periodo elegido. */
@Component({
  selector: 'page-moves', imports: [Topbar, SyncBadge, PeriodBar, MoveList, Icon, Actions, RouterLink, ShareDialog, TagDialog, TagNotice], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Movimientos"><sync-badge/></ui-topbar><main class="page">
    <label class="find"><ui-icon name="search"/><span class="sr">Buscar</span><input type="search" [value]="q()" (input)="q.set($any($event.target).value)" placeholder="Buscar nota, tag o importe" enterkeyhint="search" autocomplete="off"></label>
    @if (acc(); as a) { <button class="chip" type="button" (click)="clear()">{{ a.name }}<ui-icon name="close"/><span class="sr">Quitar filtro</span></button> }
    @if (label(); as c) { <button class="chip" type="button" (click)="clear()">{{ c.name }}<ui-icon name="close"/><span class="sr">Quitar filtro</span></button> }
    @if (!match()) { <period-bar/> }
    @if (!tag() && !match() && !picking()) { <tag-notice/> }
    <p class="count" role="status"><span class="muted">{{ list().length }} {{ list().length === 1 ? 'movimiento' : 'movimientos' }}{{ match() ? ' en todas las fechas' : '' }}</span><b class="num">{{ signed(net()) }}</b></p>
    @if (list().length || !reviewed()) { <div class="tools" [class.three]="!picking() && !reviewed()">@if (picking()) { <button class="btn" type="button" (click)="all()">{{ chosen().length === list().length ? 'Ninguno' : 'Todos' }}</button><button class="btn" type="button" (click)="stop()">Cancelar</button> } @else { <button class="btn" type="button" [disabled]="!list().length" (click)="picking.set(true)"><ui-icon name="select"/>Seleccionar</button>@if (reviewed(); as t) { <a class="btn" routerLink="/etiquetar" [queryParams]="{ tag: t }"><ui-icon name="tags"/>Repasar</a> } @else { <button class="btn" type="button" [disabled]="oga.syncing()" (click)="oga.sync()" aria-label="Sincronizar con Ogacount"><ui-icon name="sync"/>{{ oga.syncing() ? 'Trayendo…' : 'Ogacount' }}</button><a class="btn" routerLink="/banco" aria-label="Importar del banco"><ui-icon name="landmark"/>Banco</a> } }</div> }
    @if (list().length) { <move-list [list]="list()" [key]="q() + (tag() ?? '') + (cuenta() ?? '')" [removable]="true" [picking]="picking()" [picked]="picked()" (toggled)="toggle($event)"/> } @else { <section class="panel"><p class="muted">{{ match() ? 'No hay nada que coincida.' : 'Nada apuntado en este periodo.' }}</p></section> }
    @if (picking()) { <div class="bulk" role="toolbar" aria-label="Con lo elegido"><b role="status">{{ chosen().length }} {{ chosen().length === 1 ? 'elegido' : 'elegidos' }}</b><button class="btn" type="button" [disabled]="!chosen().length" (click)="tagging.set(true)"><ui-icon name="tags"/>Tags</button><button class="btn" type="button" [disabled]="!chosen().length" (click)="sharing.set(true)"><ui-icon name="users"/>Repartir</button><button class="btn danger icon" type="button" [disabled]="!chosen().length" (click)="remove()" aria-label="Borrar lo elegido"><ui-icon name="trash"/></button></div> } @else { <ui-actions/> }</main>
    @if (tagging()) { <tag-dialog [moves]="chosen()" (closed)="tagging.set(false); $event && stop()"/> }
    @if (sharing()) { <share-dialog [moves]="chosen()" (closed)="sharing.set(false); $event && stop()"/> }`,
  styles: `.find{position:relative;display:block} .find ui-icon{position:absolute;left:1rem;top:50%;transform:translateY(-50%);color:var(--muted)} .find input{width:100%;min-height:50px;border:1px solid var(--line);border-radius:99px;background:var(--surface);padding:0 1rem 0 2.9rem;font-size:1rem} .chip{justify-self:start;display:inline-flex;align-items:center;gap:.4rem;min-height:44px;border:0;border-radius:99px;padding:0 1rem;background:var(--raised);font-weight:600} .count{display:flex;justify-content:space-between} .tools{display:flex;gap:.6rem} .tools .btn{flex:1;max-width:240px} .three .btn{flex:1 1 auto;padding-inline:.7rem} @media(max-width:479px){.three ui-icon{display:none}}
    .bulk{position:fixed;z-index:4;left:50%;transform:translateX(-50%);bottom:calc(78px + env(safe-area-inset-bottom));display:flex;align-items:center;gap:.5rem;width:min(460px,calc(100vw - 1.5rem));padding:.5rem .5rem .5rem 1rem;border-radius:20px;background:var(--surface);box-shadow:0 6px 24px rgb(0 0 0/.28)} .bulk b{flex:1;line-height:1.15} .bulk .btn{border-color:var(--line);padding-inline:.8rem}
    @media(min-width:960px){ui-actions{order:-1} .bulk{position:sticky;left:auto;transform:none;bottom:1rem;width:auto}}`,
})
export class MovesPage {
  private readonly data = inject(Data); private readonly period = inject(Period); private readonly router = inject(Router); private readonly toast = inject(Toast); private readonly undo = inject(Undo); readonly oga = inject(Ogacount);
  readonly picking = signal(false); readonly picked = signal<ReadonlySet<string>>(new Set()); readonly tagging = signal(false); readonly sharing = signal(false);
  /** Identificador de tag, en la dirección: así «atrás» quita el filtro. */
  readonly tag = input<string>(); readonly cuenta = input<string>(); readonly q = signal(''); readonly signed = signed; readonly match = computed(() => matcher(this.q()));
  readonly label = computed(() => { const id = this.tag(); return id ? (this.data.tags().find((c) => c.id === id) ?? { name: 'Sin tags' }) : null; });
  readonly acc = computed(() => { const id = this.cuenta(); return id ? (this.data.accounts().find((a) => a.id === id) ?? { name: 'Cuenta borrada' }) : null; });
  readonly list = computed(() => {
    const m = this.match(), id = this.tag(), acc = this.cuenta(), names = new Map(this.data.tags().map((c) => [c.id, c.name])), accs = new Map(this.data.accounts().map((a) => [a.id, a.name]));
    const all = m ? this.data.movements().filter((x) => m([x.note, ...tagsOf(x).map((t) => names.get(t)), accs.get(x.account), accs.get(x.toAccount ?? '')], x.amount)) : within(this.data.movements(), this.period.range());
    const base = acc ? all.filter((x) => x.account === acc || x.toAccount === acc) : all;
    return id ? base.filter((x) => (names.has(id) ? tagsOf(x).includes(id) : !tagsOf(x).some((t) => names.has(t)))) : base;
  });
  readonly net = computed(() => { const a = this.cuenta(); return a ? this.list().reduce((s, m) => s + effectOn(m, a), 0) : totals(this.list()).net; });
  /** Con un tag elegido se repasa ese; con «Sin tags», los que no tienen ninguno. */
  readonly reviewed = computed(() => (this.tag() ? (this.data.tags().some((t) => t.id === this.tag()) ? this.tag()! : '$sin') : null));
  /** Solo cuenta lo que está a la vista: al cambiar de mes o de búsqueda, no se borra nada que no se vea. */
  readonly chosen = computed(() => { const p = this.picked(); return p.size ? this.list().filter((m) => p.has(m.id)) : []; });
  toggle(id: string) { this.picked.update((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }); }
  all() { this.picked.set(new Set(this.chosen().length === this.list().length ? [] : this.list().map((m) => m.id))); }
  stop() { this.picking.set(false); this.picked.set(new Set()); }
  async remove() { const l = this.chosen(); if (await this.toast.try(async () => { await this.data.run(l.map((m) => ({ do: 'delete', id: m.id }))); return true; })) { this.undo.done(l.length === 1 ? 'Borrado' : `${l.length} movimientos borrados`); this.stop(); } }
  clear() { this.router.navigate(['/movimientos']); }
}
