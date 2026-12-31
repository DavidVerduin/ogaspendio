import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { del, get } from '../core/api';
import { Data } from '../core/data';
import { Session } from '../core/session';
import { Toast } from '../core/toast';
import { Usage } from '../core/usage';
import { Icon } from '../ui/icon';
import { SyncBadge } from '../ui/sync-badge';
import { Topbar } from '../ui/topbar';

interface Device { id: string; kind: 'app' | 'web'; label: string; createdAt: number | null; lastSeen: number | null; current: boolean }

@Component({
  selector: 'page-account', imports: [FormsModule, Topbar, Icon, SyncBadge], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar back="/ajustes" heading="Mi cuenta"><sync-badge/></ui-topbar><main class="page">
    <form class="panel" (ngSubmit)="save()"><h2>Perfil</h2><p class="muted">Usuario: {{ s.user()?.username }}</p>
      <label class="field"><span>Tu nombre</span><input name="d" [(ngModel)]="name" maxlength="40" required></label><button class="btn primary">Guardar nombre</button></form>
    <form class="panel" (ngSubmit)="change()"><h2>Contraseña</h2>
      <label class="field"><span>Contraseña actual</span><input name="c" type="password" [(ngModel)]="current" autocomplete="current-password" required></label>
      <label class="field"><span>Contraseña nueva (mínimo 8 caracteres)</span><input name="n" type="password" [(ngModel)]="next" autocomplete="new-password" required></label>
      <p class="small muted">Al cambiarla se cierran tus sesiones en otros dispositivos.</p><button class="btn">Cambiar contraseña</button></form>
    @if (devices().length) { <section class="panel"><h2>Dispositivos</h2><p class="small muted">Donde tienes la sesión abierta. Si pierdes uno, retíralo: tendrá que volver a entrar.</p>
      <ul class="devices" aria-label="Dispositivos">@for (d of devices(); track d.id) { <li><ui-icon [name]="d.kind === 'app' ? 'smartphone' : 'laptop'"/><span><strong>{{ d.label || 'Dispositivo sin nombre' }}</strong><small class="muted">{{ d.current ? 'Este dispositivo' : d.lastSeen ? 'Visto el ' + day(d.lastSeen) : 'Sin fecha' }}</small></span>
        @if (!d.current) { <button class="btn" type="button" [attr.aria-label]="'Retirar ' + (d.label || 'dispositivo sin nombre')" (click)="retire(d)">Retirar</button> }</li> }</ul></section> }
    <section class="panel"><h2>Medición de uso</h2><label class="check"><input type="checkbox" [checked]="usage.on()" (change)="usage.set($any($event.target).checked)">Medir cómo uso la aplicación</label>
      <p class="small muted">Registra cuánto se tarda en apuntar y qué botones y campos se usan, para hacerlo más rápido. Nunca guarda importes, notas ni nombres de tags o cuentas. Se queda en este servidor y el detalle se borra a los 180 días. Como somos pocos usuarios, quien administra podría deducir de quién es cada dato.</p></section>
    <button class="btn danger" (click)="out()"><ui-icon name="out"/>Cerrar sesión</button></main>`,
  styles: `.devices{list-style:none;margin:0;padding:0;display:grid;gap:.6rem} .devices li{display:flex;align-items:center;gap:.7rem} .devices span{flex:1;min-width:0;display:grid} .devices strong{overflow-wrap:anywhere}`,
})
export class AccountPage {
  readonly s = inject(Session); private readonly data = inject(Data); private readonly toast = inject(Toast); readonly usage = inject(Usage);
  readonly devices = signal<Device[]>([]);
  constructor() { void this.load(); }
  /** Sin red no hay lista: el resto de la página sigue sirviendo. */
  private async load() { try { this.devices.set((await get('/auth/devices')).devices); } catch { /* sin conexión */ } }
  day(t: number) { return new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }); }
  async retire(d: Device) {
    if (!confirm(`¿Retirar «${d.label || 'Dispositivo sin nombre'}»? Tendrá que volver a entrar.`)) return;
    await this.toast.try(() => del(`/auth/devices/${d.id}`), 'Dispositivo retirado'); await this.load();
  }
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
