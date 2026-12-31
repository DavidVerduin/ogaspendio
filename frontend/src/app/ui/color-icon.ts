import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { inkOn } from '@shared/src/format.js';
import { Icon } from './icon';

/** Icono sobre su color, con la tinta que mejor se lee. */
@Component({
  selector: 'color-icon', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush, template: `<ui-icon [name]="icon()"/>`,
  host: { '[style.background]': 'color()', '[style.color]': 'ink()' },
  styles: `:host{display:inline-grid;place-items:center;width:2.75rem;height:2.75rem;border-radius:32%;flex:none}`,
})
export class ColorIcon { readonly icon = input.required<string>(); readonly color = input.required<string>(); readonly ink = computed(() => inkOn(this.color())); }
