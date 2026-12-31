import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Data } from '../core/data';
import { APK, native } from '../core/native';
import { Icon } from './icon';

/** Estado de la sincronización. Discreto, pero lo pendiente se ve siempre: es lo único que se perdería si se borran los datos del navegador. */
@Component({
  selector: 'sync-badge', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button type="button" [class]="d.state()" (click)="tap()" [attr.aria-label]="text() + '. ' + (d.state() === 'login' ? 'Entrar' : d.state() === 'old' ? 'Actualizar' : 'Sincronizar ahora')"><ui-icon [name]="icon()"/><span aria-hidden="true">{{ text() }}</span></button>`,
  styles: `button{display:inline-flex;align-items:center;gap:.45rem;min-height:44px;padding:0 .7rem;border:0;border-radius:99px;background:none;color:var(--muted);font-size:.86rem;font-weight:600} .offline,.login,.old{color:var(--warn)} .error{color:var(--out)} .busy ui-icon{animation:g 1s linear infinite} @keyframes g{to{transform:rotate(360deg)}}`,
})
export class SyncBadge {
  readonly d = inject(Data); private readonly router = inject(Router);
  readonly text = computed(() => {
    const n = this.d.pending(), wait = n ? `${n} ${n === 1 ? 'pendiente' : 'pendientes'}` : '';
    switch (this.d.state()) { case 'offline': return wait ? `Sin conexión · ${wait}` : 'Sin conexión'; case 'login': return 'Entra para sincronizar'; case 'old': return 'Hay una versión nueva'; case 'error': return wait || 'No se ha podido sincronizar'; default: return wait || (this.d.saving() ? 'Guardando…' : this.d.ready() ? 'Al día' : 'Preparando…'); }
  });
  readonly icon = computed(() => ({ offline: 'offline', login: 'user', old: 'sync', error: 'alert', busy: 'sync', ok: 'cloud' })[this.d.state()]);
  tap() { if (this.d.state() === 'login') this.router.navigate(['/entrar'], { queryParams: { otra: 1 } }); else if (this.d.state() === 'old') { if (native) open(APK, '_blank'); else location.reload(); } else this.d.sync(); }
}
