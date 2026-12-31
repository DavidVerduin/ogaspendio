import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { native, Screen } from './native';
import { AUTO, THEMES } from './themes';

const KEY = 'ogaspendio.tema';

/** Aplica la paleta. La última se recuerda en el dispositivo para no parpadear al abrir. */
@Injectable({ providedIn: 'root' })
export class Look {
  private readonly doc = inject(DOCUMENT);
  private readonly dark = matchMedia('(prefers-color-scheme: dark)');
  readonly choice = signal(localStorage.getItem(KEY) ?? 'auto');
  constructor() { this.dark.addEventListener('change', () => this.paint()); this.paint(); }

  set(id: string) { if (id !== this.choice()) { this.choice.set(id); localStorage.setItem(KEY, id); } this.paint(); }
  private paint() {
    const id = this.choice() === 'auto' ? AUTO[this.dark.matches ? 'dark' : 'light'] : this.choice();
    const t = THEMES.find((x) => x.id === id) ?? THEMES[0], root = this.doc.documentElement;
    for (const [k, v] of Object.entries(t.vars)) root.style.setProperty(`--${k}`, v);
    root.style.colorScheme = t.dark ? 'dark' : 'light'; root.dataset['theme'] = t.id;
    if (native) Screen.bars({ dark: t.dark }).catch(() => {});
    this.doc.querySelector('meta[name=theme-color]')?.setAttribute('content', t.vars['bg']);
  }
}
