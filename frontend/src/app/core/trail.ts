import { inject, Injectable } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';

/** Desde dónde se ha llegado a la pantalla actual. Se crea al arrancar para no perderse ninguna navegación. */
@Injectable({ providedIn: 'root' })
export class Trail {
  private readonly router = inject(Router);
  from: string | null = null; shortcut = false;
  constructor() {
    this.router.events.subscribe((e) => {
      if (!(e instanceof NavigationStart)) return;
      this.from = this.router.navigated ? this.router.url.split('?')[0] : null; this.shortcut = Boolean(this.router.currentNavigation()?.extras.state?.['atajo']);
    });
  }
}
