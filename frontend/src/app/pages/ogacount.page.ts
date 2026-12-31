import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Ogacount } from '../core/ogacount';
import { Toast } from '../core/toast';
import { Topbar } from '../ui/topbar';

/** Conexión con Ogacount. */
@Component({
  selector: 'page-ogacount', imports: [Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Ogacount" back="/ajustes"/><main class="page">
    @if (error(); as e) { <section class="panel"><p class="error" role="alert">{{ e }}</p><button class="btn" type="button" (click)="load()">Reintentar</button></section> }
    @else if (oga.name() === null) { <form class="panel" (submit)="$event.preventDefault(); enter()"><h2>Conectar</h2><p class="muted">Entra con tu cuenta de Ogacount para repartir gastos desde aquí. La contraseña se usa una vez y no se guarda.</p>
      <label class="field">Usuario de Ogacount<input #u name="username" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="60" [value]="user()" (input)="user.set(u.value)"></label>
      <label class="field">Contraseña de Ogacount<input #p name="password" type="password" autocomplete="off" required maxlength="200" [value]="pass()" (input)="pass.set(p.value)"></label>
      <button class="btn primary" [disabled]="busy() || !user().trim() || !pass()">{{ busy() ? 'Conectando…' : 'Conectar' }}</button></form> }
    @else if (oga.name(); as n) { <section class="panel"><h2>Conectado como {{ n }}</h2><p class="muted">Abre un gasto, o elige varios en Movimientos, y toca «Repartir». Aquí queda solo tu parte; el gasto entero va a tu grupo.</p><button class="btn" type="button" [disabled]="busy()" (click)="leave()">Desconectar</button></section> }
    @else { <p class="muted" role="status">Cargando…</p> }</main>`,
})
export class OgacountPage implements OnInit {
  readonly oga = inject(Ogacount); private readonly toast = inject(Toast);
  readonly error = signal(''); readonly busy = signal(false); readonly user = signal(''); readonly pass = signal('');
  ngOnInit() { void this.load(); }
  async load() { this.error.set(''); try { await this.oga.load(); } catch (e: any) { this.error.set(e.message); } }
  private async work(fn: () => Promise<void>, ok: string) { if (this.busy()) return; this.busy.set(true); await this.toast.try(fn, ok); this.busy.set(false); }
  enter() { return this.work(async () => { await this.oga.connect(this.user().trim(), this.pass()); this.pass.set(''); }, 'Conectado con Ogacount'); }
  leave() { return this.work(() => this.oga.disconnect(), 'Desconectado. Lo ya repartido se queda como está'); }
}
