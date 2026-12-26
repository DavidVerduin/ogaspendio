import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Data } from '../core/data';
import { Icon } from './icon';

/** Aviso de cambios que el servidor rechazó o que coincidieron con los de otro dispositivo. */
@Component({
  selector: 'sync-notice', imports: [RouterLink, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (text(); as t) { <a class="panel" routerLink="/historico"><ui-icon name="alert"/><span class="grow">{{ t }}</span><ui-icon name="next"/></a> }`,
  styles: `:host:empty{display:none} a{display:flex;align-items:center;gap:.8rem;padding:.8rem 1rem;color:var(--text);text-decoration:none;font-weight:600} ui-icon:first-child{color:var(--warn)}`,
})
export class SyncNotice {
  private readonly d = inject(Data);
  readonly text = computed(() => {
    const r = this.d.rejected(), n = this.d.notices(); if (r) return r === 1 ? 'Un cambio no se ha podido guardar en el servidor' : `${r} cambios no se han podido guardar en el servidor`;
    return n ? (n === 1 ? 'Un cambio coincidió con otro hecho en otro dispositivo' : `${n} cambios coincidieron con otros hechos en otro dispositivo`) : '';
  });
}
