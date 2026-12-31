import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, Router, RouterLinkActive, RouterOutlet } from '@angular/router';
import { APK } from '../core/native';
import { Pwa } from '../core/pwa';
import { Undo } from '../core/undo';
import { Tour } from '../tour/tour';
import { Icon } from './icon';
import { SyncBadge } from './sync-badge';

/** Marco de la aplicación: barra inferior en el móvil y lateral en pantallas anchas. */
@Component({
  selector: 'ui-shell', imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, SyncBadge], changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'key($event)' },
  template: `<div class="body">@if (pwa.waiting()) { <p class="new" role="status"><span>Hay una versión nueva</span><button class="btn" type="button" (click)="pwa.update()">Actualizar</button></p> }
    @if (pwa.apk(); as v) { <p class="new" role="status"><span>Hay una versión nueva, la 1.0.{{ v }}</span><a class="btn primary" [href]="APK" target="_blank" rel="noopener">Descargar</a><button class="btn ghost" type="button" (click)="pwa.skip()">Ahora no</button></p> }<router-outlet/></div>
    <nav aria-label="Principal"><a class="brand" routerLink="/"><img src="favicon.svg" alt="" width="36" height="36"><b class="num">Ogaspendio</b></a>
      @for (l of links; track l.url) { <a class="tab" [routerLink]="l.url" routerLinkActive="on" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: l.url === '/' }"><ui-icon [name]="l.icon"/><span>{{ l.name }}</span></a> }
      <div class="foot"><sync-badge/></div></nav>`,
  styles: `:host{display:block;min-height:100dvh} .body{padding-bottom:calc(72px + var(--bottom))}
    .new{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .6rem;max-width:720px;margin:0 auto;padding:calc(.5rem + var(--top)) 1rem .5rem;font-weight:600} .new span{flex:1 1 12rem}
    nav{position:fixed;inset:auto 0 0;z-index:5;display:flex;background:var(--surface);border-top:1px solid var(--line);padding:4px 4px calc(4px + var(--bottom))} .brand,.foot{display:none}
    .tab{flex:1;display:grid;justify-items:center;align-content:center;gap:2px;min-height:56px;border-radius:14px;color:var(--muted);text-decoration:none;font-size:.78rem;font-weight:600} .tab.on{color:var(--accent);background:var(--raised)}
    @media(min-width:960px){:host{display:grid;grid-template-columns:232px 1fr}.body{grid-column:2;padding:0}
      nav{inset:0 auto 0 0;width:232px;flex-direction:column;gap:6px;border:0;border-right:1px solid var(--line);padding:20px 14px}
      .brand{display:flex;align-items:center;gap:.7rem;color:var(--text);text-decoration:none;font-size:1.25rem;padding:0 .5rem 1rem} .foot{display:block;margin-top:auto}
      .tab{flex:none;display:flex;align-items:center;justify-content:flex-start;gap:.8rem;min-height:48px;padding:0 .9rem;font-size:1rem}}`,
})
export class Shell {
  readonly pwa = inject(Pwa); readonly APK = APK; private readonly undo = inject(Undo); private readonly tour = inject(Tour); private readonly router = inject(Router);
  readonly links = [{ url: '/', name: 'Inicio', icon: 'home' }, { url: '/movimientos', name: 'Movimientos', icon: 'list' }, { url: '/estadisticas', name: 'Estadísticas', icon: 'chart' }, { url: '/ajustes', name: 'Ajustes', icon: 'settings' }];
  /** Atajos: Ctrl+Z y Ctrl+Mayús+Z para deshacer y rehacer; «g» e «i» para apuntar gasto e ingreso. */
  key(e: KeyboardEvent): void {
    if (this.tour.id() || (e.target as HTMLElement).closest?.('input,select,textarea,dialog')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); if (k === 'y' || e.shiftKey) this.undo.redo(); else this.undo.undo(); }
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && (k === 'g' || k === 'i')) { e.preventDefault(); this.router.navigate(['/nuevo', k === 'g' ? 'gasto' : 'ingreso'], { state: { atajo: true } }); }
  }
}
