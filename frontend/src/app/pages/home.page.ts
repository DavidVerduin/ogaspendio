import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Data } from '../core/data';
import { Session } from '../core/session';
import { SyncBadge } from '../ui/sync-badge';
import { Topbar } from '../ui/topbar';

@Component({
  selector: 'page-home', imports: [Topbar, SyncBadge], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar [heading]="'Hola, ' + s.user()?.displayName"><sync-badge/></ui-topbar>
    <main class="page"><section class="panel"><h2>Tu cuenta está lista</h2><p class="muted">{{ data.categories().length }} categorías y {{ data.accounts().length }} cuentas preparadas.</p></section></main>`,
})
export class HomePage { readonly s = inject(Session); readonly data = inject(Data); }
