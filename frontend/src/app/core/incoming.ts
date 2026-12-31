import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Files, native } from './native';

/** Un fichero que otra aplicación del móvil ha abierto o compartido con Ogaspendio. Espera aquí hasta que haya sesión y lo recoja la pantalla de importar. */
@Injectable({ providedIn: 'root' })
export class Incoming {
  readonly file = signal<{ name: string; bytes: Uint8Array | null; error: string } | null>(null); private readonly router = inject(Router);
  start() {
    if (!native) return;
    void Files.addListener('file', ({ name, data, error }) => {
      this.file.set({ name, bytes: data ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) : null, error: error === 'grande' ? 'Ese fichero es demasiado grande' : error ? 'No se ha podido abrir ese fichero' : '' });
      void this.router.navigateByUrl('/banco');
    });
  }
}
