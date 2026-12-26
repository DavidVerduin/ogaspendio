import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Session } from '../core/session';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

@Component({
  selector: 'page-home', imports: [Topbar, Icon, RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar [heading]="'Hola, ' + s.user()?.displayName">
      @if (s.user()?.role === 'admin') { <a class="btn ghost icon" routerLink="/admin" aria-label="Administración"><ui-icon name="shield"/></a> }
      <a class="btn ghost icon" routerLink="/cuenta" aria-label="Mi cuenta"><ui-icon name="user"/></a></ui-topbar>
    <main class="page"><section class="panel"><h2>Tu cuenta está lista</h2><p class="muted">Aquí aparecerán tus gastos.</p></section></main>`,
})
export class HomePage { readonly s = inject(Session); }
