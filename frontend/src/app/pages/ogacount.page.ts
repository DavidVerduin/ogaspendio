import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { today } from '@shared/src/dates.js';
import { Data } from '../core/data';
import { OgaGroup, Ogacount } from '../core/ogacount';
import { Toast } from '../core/toast';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

/** Conexión con Ogacount y qué se trae de allí. */
@Component({
  selector: 'page-ogacount', imports: [Topbar, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Ogacount" back="/ajustes"/><main class="page">
    @if (error(); as e) { <section class="panel"><p class="error" role="alert">{{ e }}</p><button class="btn" type="button" (click)="load()">Reintentar</button></section> }
    @else if (oga.name() === null) { <form class="panel" (submit)="$event.preventDefault(); enter()"><h2>Conectar</h2><p class="muted">Entra con tu cuenta de Ogacount para repartir gastos desde aquí. La contraseña se usa una vez y no se guarda.</p>
      <label class="field">Usuario de Ogacount<input #u name="username" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="60" [value]="user()" (input)="user.set(u.value)"></label>
      <label class="field">Contraseña de Ogacount<input #p name="password" type="password" autocomplete="off" required maxlength="200" [value]="pass()" (input)="pass.set(p.value)"></label>
      <button class="btn primary" [disabled]="busy() || !user().trim() || !pass()">{{ busy() ? 'Conectando…' : 'Conectar' }}</button></form> }
    @else if (oga.name(); as n) { <form class="panel" (submit)="$event.preventDefault(); sync(since.value)"><h2>Sincronizar</h2><p class="muted">Trae tu parte de los gastos de tus grupos, sin tags, y después te ayuda a ponérselos. Los pagos entre personas no se traen.</p>
        <label class="field">Traer gastos desde<input #since type="date" required [value]="oga.since() ?? oga.suggested" [max]="today" (change)="since.value && oga.since() && oga.setSync({ ogaSince: since.value })"></label>
        <label class="field">Apuntarlos en la cuenta<select (change)="oga.setSync({ ogaAccount: $any($event.target).value })">@for (a of accounts(); track a.id) { <option [value]="a.id" [selected]="a.id === oga.account()">{{ a.name }}</option> }</select></label>
        @if (groups(); as gs) { @if (gs.length) { <fieldset><legend>Grupos</legend>@for (g of gs; track g.id) { <label class="check"><input type="checkbox" [checked]="!oga.off().has(g.id)" (change)="toggle(g.id)">{{ g.name }}</label> }</fieldset> } @else { <p>No tienes ningún grupo en euros en el que hayas dicho quién eres.</p> } }
        <button class="btn primary" [disabled]="oga.syncing()"><ui-icon name="sync"/>{{ oga.syncing() ? 'Sincronizando…' : 'Sincronizar' }}</button>
        @if (oga.hidden(); as h) { <p class="small muted">{{ h === 1 ? 'Hay 1 gasto que borraste aquí y no se ha traído.' : 'Hay ' + h + ' gastos que borraste aquí y no se han traído.' }}</p><button class="btn" type="button" [disabled]="oga.syncing()" (click)="oga.sync(true)">Volver a traerlos</button> }</form>
      <section class="panel"><h2>Conectado como {{ n }}</h2><p class="muted">Abre un gasto, o elige varios en Movimientos, y toca «Repartir». Aquí queda solo tu parte; el gasto entero va a tu grupo.</p><button class="btn" type="button" [disabled]="busy()" (click)="leave()">Desconectar</button></section> }
    @else { <p class="muted" role="status">Cargando…</p> }</main>`,
  styles: `fieldset{border:0;padding:0;margin:0}`,
})
export class OgacountPage implements OnInit {
  readonly oga = inject(Ogacount); private readonly toast = inject(Toast);
  readonly error = signal(''); readonly busy = signal(false); readonly user = signal(''); readonly pass = signal(''); readonly groups = signal<OgaGroup[] | null>(null); readonly today = today();
  private readonly data = inject(Data); readonly accounts = computed(() => this.data.accounts().filter((a) => !a.archived));
  ngOnInit() { void this.load(); }
  /** Si la conexión ha caducado no es un error: sale el formulario para conectar. */
  async load() { this.error.set(''); try { await this.oga.load(); if (this.oga.name()) this.groups.set((await this.oga.groups()).filter((g) => g.ready)); } catch (e: any) { if (this.oga.name() !== null) this.error.set(e.message); } }
  private async work(fn: () => Promise<void>, ok: string) { if (this.busy()) return; this.busy.set(true); await this.toast.try(fn, ok); this.busy.set(false); }
  enter() { return this.work(async () => { await this.oga.connect(this.user().trim(), this.pass()); this.pass.set(''); await this.load(); }, 'Conectado con Ogacount'); }
  toggle(id: string) { const s = new Set(this.oga.off()); if (!s.delete(id)) s.add(id); void this.oga.setSync({ ogaOff: [...s] }); }
  /** La primera vez queda guardada la fecha que se ve, aunque no se haya tocado. */
  async sync(since: string) { if (since !== this.oga.since()) await this.oga.setSync({ ogaSince: since }); await this.oga.sync(); }
  leave() { return this.work(() => this.oga.disconnect(), 'Desconectado. Lo ya repartido se queda como está'); }
}
