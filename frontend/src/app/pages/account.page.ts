import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Data } from '../core/data';
import { Session } from '../core/session';
import { Toast } from '../core/toast';
import { Usage } from '../core/usage';
import { Icon } from '../ui/icon';
import { SyncBadge } from '../ui/sync-badge';
import { Topbar } from '../ui/topbar';

@Component({
  selector: 'page-account', imports: [FormsModule, Topbar, Icon, SyncBadge], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar back="/ajustes" heading="Mi cuenta"><sync-badge/></ui-topbar><main class="page">
    <form class="panel" (ngSubmit)="save()"><h2>Perfil</h2><p class="muted">Usuario: {{ s.user()?.username }}</p>
      <label class="field"><span>Tu nombre</span><input name="d" [(ngModel)]="name" maxlength="40" required></label><button class="btn primary">Guardar nombre</button></form>
    <form class="panel" (ngSubmit)="change()"><h2>Contraseña</h2>
      <label class="field"><span>Contraseña actual</span><input name="c" type="password" [(ngModel)]="current" autocomplete="current-password" required></label>
      <label class="field"><span>Contraseña nueva (mínimo 8 caracteres)</span><input name="n" type="password" [(ngModel)]="next" autocomplete="new-password" required></label>
      <p class="small muted">Al cambiarla se cierran tus sesiones en otros dispositivos.</p><button class="btn">Cambiar contraseña</button></form>
    <section class="panel"><h2>Medición de uso</h2><label class="check"><input type="checkbox" [checked]="usage.on()" (change)="usage.set($any($event.target).checked)">Medir cómo uso la aplicación</label>
      <p class="small muted">Registra cuánto se tarda en apuntar y qué botones y campos se usan, para hacerlo más rápido. Nunca guarda importes, notas ni nombres de categorías o cuentas. Se queda en este servidor y el detalle se borra a los 180 días. Como somos pocos usuarios, quien administra podría deducir de quién es cada dato.</p></section>
    <button class="btn danger" (click)="out()"><ui-icon name="out"/>Cerrar sesión</button></main>`,
})
export class AccountPage {
  readonly s = inject(Session); private readonly data = inject(Data); private readonly toast = inject(Toast); readonly usage = inject(Usage);
  name = this.s.user()?.displayName ?? ''; current = ''; next = '';
  save() { return this.toast.try(() => this.s.update({ displayName: this.name }), 'Nombre guardado'); }
  async change() {
    const ok = await this.toast.try(async () => { await this.s.update({ password: this.next, currentPassword: this.current }); return true; }, 'Contraseña cambiada');
    if (ok) this.current = this.next = '';
  }
  /** Salir borra los datos de este dispositivo. Si queda algo sin enviar, se perdería: hay que confirmarlo. */
  async out() {
    const n = this.data.pending();
    if (n && !confirm(`Hay ${n} ${n === 1 ? 'cambio' : 'cambios'} sin sincronizar que se perderán si cierras sesión ahora. ¿Cerrar de todas formas?`)) return;
    await this.toast.try(async () => { await this.s.logout(); await this.data.wipe(); location.href = '/entrar'; });
  }
}
