import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from './icon';

/** Los dos botones grandes: apuntar gasto e ingreso. */
@Component({
  selector: 'ui-actions', imports: [RouterLink, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a class="out" routerLink="/nuevo/gasto" aria-label="Apuntar gasto"><ui-icon name="minus"/>Gasto</a><a class="in" routerLink="/nuevo/ingreso" aria-label="Apuntar ingreso"><ui-icon name="plus"/>Ingreso</a>`,
  styles: `:host{position:fixed;z-index:4;left:50%;transform:translateX(-50%);bottom:calc(78px + env(safe-area-inset-bottom));display:flex;gap:10px;width:min(420px,calc(100vw - 2rem))} a{flex:1;display:flex;align-items:center;justify-content:center;gap:.5rem;min-height:60px;border-radius:20px;color:var(--surface);text-decoration:none;font:700 1.1rem var(--display);box-shadow:0 6px 20px rgb(0 0 0/.22)} .out{background:var(--out);flex:1.5} .in{background:var(--in)} a:active{transform:scale(.97)}
    @media(min-width:960px){:host{position:static;transform:none;width:auto} a{min-height:52px;box-shadow:none}}`,
})
export class Actions {}
