import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { accessOf } from '../core/api';
import { Incoming } from '../core/incoming';
import { native } from '../core/native';
import { Session } from '../core/session';

@Component({
  selector: 'page-auth', imports: [FormsModule], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main><div class="hero"><img src="favicon.svg" alt="" width="72" height="72"><h1>Ogaspendio</h1><p class="muted">Tus gastos, apuntados en tres toques.</p></div>
    <form class="panel" (ngSubmit)="send()">
      <h2>{{ signup() ? 'Crear cuenta' : 'Entrar' }}</h2>
      @if (incoming.file(); as f) { <p role="status">Entra para ver los movimientos de <b>{{ f.name }}</b>.</p> }
      @if (native) { <label class="field"><span>Dirección de tu servidor</span><input name="s" [(ngModel)]="server" inputmode="url" autocapitalize="none" autocomplete="url" spellcheck="false" aria-describedby="dir" required></label><p class="small muted" id="dir">La misma con la que abres Ogaspendio en el navegador.</p> }
      <label class="field"><span>Usuario</span><input name="u" [(ngModel)]="username" autocomplete="username" autocapitalize="none" required></label>
      @if (signup()) { <label class="field"><span>Tu nombre</span><input name="d" [(ngModel)]="displayName" autocomplete="nickname"></label> }
      <label class="field"><span>Contraseña{{ signup() ? ' (mínimo 8 caracteres)' : '' }}</span><input name="p" type="password" [(ngModel)]="password" [autocomplete]="signup() ? 'new-password' : 'current-password'" required></label>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <button class="btn primary" [disabled]="busy()">{{ signup() ? 'Crear cuenta' : 'Entrar' }}</button>
      @if (s.registrationOpen()) { <button class="btn ghost" type="button" (click)="signup.set(!signup()); error.set('')">{{ signup() ? 'Ya tengo cuenta' : 'Crear una cuenta nueva' }}</button> }
      @else { <p class="small muted">El registro está cerrado. Pide una cuenta al administrador.</p> }
    </form></main>`,
  styles: `main{min-height:100dvh;display:grid;gap:2rem;align-content:center;justify-content:center;grid-template-columns:min(400px,calc(100vw - 2rem));padding:2rem 0}
    .hero{display:grid;gap:.5rem;justify-items:center;text-align:center} h1{font-size:2.4rem} @media(min-width:900px){main{grid-template-columns:380px 400px;align-items:center;gap:5rem}.hero{justify-items:start;text-align:left}h1{font-size:3.4rem}}`,
})
export class AuthPage {
  readonly s = inject(Session); private readonly router = inject(Router);
  readonly volver = input<string>(); /** La sesión caducó: hay usuario recordado, pero debe volver a entrar. */ readonly otra = input<string>();
  readonly signup = signal(false); readonly error = signal(''); readonly busy = signal(false);
  readonly incoming = inject(Incoming); readonly native = native; server = accessOf()?.server ?? '';
  username = ''; displayName = ''; password = '';
  constructor() { this.s.load().then(() => { if (!this.s.user()) return; if (this.otra()) this.username = this.s.user()!.username; else this.go(); }).catch(() => {}); }
  /** Tras volver a entrar se recarga: puede ser otro usuario, con otros datos. */
  private go() { const v = this.volver(), url = v && /^\/(?!\/)/.test(v) ? v : '/'; if (this.otra()) location.href = url; else this.router.navigateByUrl(url); }
  async send() {
    this.busy.set(true); this.error.set('');
    try {
      if (this.signup()) await this.s.register({ username: this.username, displayName: this.displayName || this.username, password: this.password }, this.server);
      else await this.s.login(this.username, this.password, this.server);
      this.go();
    } catch (e: any) { this.error.set(e.message); } finally { this.busy.set(false); }
  }
}
