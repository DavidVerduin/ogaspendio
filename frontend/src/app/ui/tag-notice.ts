import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Data } from '../core/data';
import { Icon } from './icon';

/** Lo que ha llegado sin tags, al importar o al sincronizar. Lleva a etiquetarlo deprisa. */
@Component({
  selector: 'tag-notice', imports: [RouterLink, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (data.untagged().length; as n) { <a class="panel" routerLink="/etiquetar"><ui-icon name="tags"/><span class="grow">{{ n }} {{ n === 1 ? 'movimiento' : 'movimientos' }} sin tags</span><span class="go">Etiquetar</span><ui-icon name="next"/></a> }`,
  styles: `:host:not(:has(a)){display:none} a{display:flex;align-items:center;gap:.8rem;padding:.8rem 1rem;color:var(--text);text-decoration:none;font-weight:600} .go{color:var(--accent)}`,
})
export class TagNotice { readonly data = inject(Data); }
