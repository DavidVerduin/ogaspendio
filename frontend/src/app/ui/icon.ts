import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { inject } from '@angular/core';
import { ICONS } from './icons';

/** Icono de línea de Lucide (licencia ISC). Solo entran en el paquete los de `icons.ts`. */
@Component({
  selector: 'ui-icon', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" [innerHTML]="d()"></svg>`,
  styles: `:host{display:inline-flex;width:1.35em;height:1.35em;flex:none} svg{width:100%;height:100%}`,
})
export class Icon {
  readonly name = input.required<string>();
  private readonly safe = inject(DomSanitizer);
  // El contenido sale de constantes del paquete, nunca de datos del usuario.
  readonly d = computed(() => this.safe.bypassSecurityTrustHtml((ICONS[this.name()] ?? ICONS['circle-help']).map(([tag, a]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('')));
}
