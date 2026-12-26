import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from './icon';

@Component({
  selector: 'ui-topbar', imports: [RouterLink, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<header [class.wide]="wide()">@if (back(); as b) { <a class="btn ghost icon" [routerLink]="b" aria-label="Volver"><ui-icon name="back"/></a> }<h1 class="ell grow">{{ heading() }}</h1><ng-content/></header>`,
  styles: `header{display:flex;align-items:center;gap:.4rem;max-width:720px;margin:0 auto;padding:calc(.6rem + env(safe-area-inset-top)) 1rem .4rem;min-height:64px} h1{font-size:1.4rem} @media(min-width:960px){.wide{max-width:1120px}}`,
})
export class Topbar { readonly heading = input.required<string>(); readonly back = input<string>(); readonly wide = input(false); }
