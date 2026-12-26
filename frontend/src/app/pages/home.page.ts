import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Data } from '../core/data';
import { Actions } from '../ui/actions';
import { MoveRow } from '../ui/move-row';
import { SyncBadge } from '../ui/sync-badge';
import { Topbar } from '../ui/topbar';

@Component({
  selector: 'page-home', imports: [Topbar, SyncBadge, Actions, MoveRow], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Últimos movimientos"><sync-badge/></ui-topbar>
    <main class="page"><ui-actions/><section class="panel">@for (m of last(); track m.id) { <move-row [m]="m"/> } @empty { <p class="muted">Todavía no hay nada. Toca «Gasto» para apuntar el primero.</p> }</section></main>`,
  styles: `.panel{gap:0}`,
})
export class HomePage { readonly data = inject(Data); readonly last = computed(() => [...this.data.movements()].sort((a, b) => (a.date === b.date ? (b.at ?? 0) - (a.at ?? 0) : a.date < b.date ? 1 : -1)).slice(0, 20)); }
