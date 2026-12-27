import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { get, patch } from '../core/api';
import { Session } from '../core/session';
import { Toast } from '../core/toast';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

@Component({
  selector: 'page-admin', imports: [Topbar, RouterLink, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar back="/ajustes" heading="Administración"/>@if (data(); as d) {<main class="page"><a class="btn" routerLink="/admin/uso"><ui-icon name="chart"/>Cómo se usa la aplicación</a>
    <section class="panel"><h2>Registro</h2><label class="check"><input type="checkbox" [checked]="d.registrationOpen" (change)="reg($any($event.target).checked)">Cualquiera puede crear una cuenta</label></section>
    <section class="panel"><h2>Usuarios ({{ d.users.length }})</h2>
      @for (u of d.users; track u.id) { <div class="u">
        <div class="grow"><b>{{ u.displayName }}</b> @if (u.role === 'admin') { <span class="badge">admin</span> } @if (u.disabled) { <span class="badge">desactivado</span> }<div class="small muted ell">{{ u.username }}</div></div>
        @if (u.id !== s.user()?.id) { <button class="btn" (click)="reset(u)">Nueva contraseña</button><button class="btn" [class.danger]="!u.disabled" (click)="toggle(u)">{{ u.disabled ? 'Activar' : 'Desactivar' }}</button> }
      </div> }</section></main>}`,
  styles: `.u{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;border-top:1px solid var(--line);padding-top:.8rem} .u .grow{flex:1 1 180px}`,
})
export class AdminPage {
  readonly s = inject(Session); private readonly toast = inject(Toast); readonly data = signal<any>(null);
  constructor() { this.load(); }
  load() { return this.toast.try(async () => this.data.set(await get('/admin'))); }
  async reg(v: boolean) { await this.toast.try(() => patch('/admin/settings', { registrationOpen: v }), v ? 'Registro abierto' : 'Registro cerrado'); this.load(); }
  async toggle(u: any) { await this.toast.try(() => patch(`/admin/users/${u.id}`, { disabled: !u.disabled })); this.load(); }
  async reset(u: any) {
    const password = prompt(`Contraseña nueva para ${u.displayName} (mínimo 8 caracteres)`);
    if (password) await this.toast.try(() => patch(`/admin/users/${u.id}`, { password }), 'Contraseña cambiada. Sus sesiones se han cerrado');
  }
}
