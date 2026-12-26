import { Injectable, signal } from '@angular/core';

interface Item { id: number; text: string; bad: boolean; action?: { name: string; run: () => void }; }
@Injectable({ providedIn: 'root' })
export class Toast {
  readonly items = signal<Item[]>([]);
  private n = 0;
  /** Con acción («Deshacer») sustituye al aviso anterior y dura más. */
  show(text: string, bad = false, action?: Item['action']) {
    const id = ++this.n;
    this.items.update((l) => [...(action ? [] : l.slice(-2)), { id, text, bad, action }]);
    setTimeout(() => this.close(id), action ? 7000 : bad ? 6000 : 3000);
  }
  close(id: number) { this.items.update((l) => l.filter((x) => x.id !== id)); }
  /** Ejecuta una acción y muestra el error si falla. Devuelve undefined en ese caso. */
  async try<T>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
    try { const r = await fn(); if (ok) this.show(ok); return r; }
    catch (e: any) { this.show(e?.message || 'Algo ha fallado', true); return undefined; }
  }
}
