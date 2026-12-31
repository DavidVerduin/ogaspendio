import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Data } from '../core/data';
import { Look } from '../core/look';
import { APK } from '../core/native';
import { Pwa } from '../core/pwa';
import { Session } from '../core/session';
import { THEMES } from '../core/themes';
import { IDS, PLACES } from '../tour/steps';
import { Tour } from '../tour/tour';
import { Icon } from '../ui/icon';
import { SyncBadge } from '../ui/sync-badge';
import { Topbar } from '../ui/topbar';

@Component({
  selector: 'page-settings', imports: [Topbar, Icon, RouterLink, SyncBadge], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Ajustes"><sync-badge/></ui-topbar><main class="page">
    <section class="panel"><h2 id="t">Colores</h2><div class="themes" role="radiogroup" aria-labelledby="t">
      <button type="button" role="radio" [attr.aria-checked]="look.choice() === 'auto'" (click)="data.setTheme('auto')"><span class="sw split"><i [style.background]="themes[0].vars['bg']"></i><i [style.background]="themes[3].vars['bg']"></i></span>Automático</button>
      @for (t of themes; track t.id) { <button type="button" role="radio" [attr.aria-checked]="look.choice() === t.id" (click)="data.setTheme(t.id)">
        <span class="sw" [style.background]="t.vars['bg']"><i [style.background]="t.vars['surface']"></i><i [style.background]="t.vars['accent']"></i><i [style.background]="t.vars['out']"></i></span>{{ t.name }}</button> }
    </div><p class="small muted">Se guarda en tu cuenta y cambia en todos tus dispositivos. «Automático» sigue al modo claro u oscuro del sistema.</p></section>
    @if (!pwa.installed) { <section class="panel"><h2>Instalar</h2>@if (pwa.prompt()) { <p class="muted">Se abre como una aplicación más y funciona sin conexión.</p><button class="btn primary" type="button" (click)="pwa.install()">Instalar en este dispositivo</button> }
      @else if (!pwa.secure) { <p class="muted">Para instalarla y abrirla sin conexión hay que entrar por su dirección segura (https).</p> }
      @else if (pwa.ios) { <p class="muted">En Safari, toca «Compartir» y después «Añadir a pantalla de inicio». Así funciona sin conexión.</p> }
      @else { <p class="muted">Abre el menú del navegador y elige «Instalar aplicación» o «Añadir a pantalla de inicio».</p> }
      <p class="muted">En un móvil Android, mejor la aplicación: <a [href]="APK">descargar Ogaspendio para Android</a>.</p></section> }
    <section class="panel links">@for (l of links(); track l.url) { <a [routerLink]="l.url"><ui-icon [name]="l.icon"/><span class="grow">{{ l.name }}</span><ui-icon name="next"/></a> }</section>
    <section class="panel" data-tour="tutoriales"><h2>Tutoriales</h2><p class="muted">Uno por pantalla, sobre los botones de verdad.</p><div class="tours">@for (x of IDS; track x) { <button class="btn" type="button" (click)="tour.repeat(x)">{{ PLACES[x].name }}</button> }</div></section>@if (pwa.code()) { <p class="small muted ver">Versión 1.0.{{ pwa.code() }}</p> }</main>`,
  styles: `.themes{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:.5rem} .themes button{display:grid;gap:.45rem;justify-items:center;padding:.6rem .2rem;border:2px solid var(--line);border-radius:16px;background:none;font-weight:600;font-size:.84rem;min-height:92px} .themes [aria-checked=true]{border-color:var(--accent);background:var(--raised)}
    .sw{width:54px;height:40px;border-radius:12px;border:1px solid var(--line);display:flex;align-items:center;justify-content:center;gap:4px;overflow:hidden} .sw i{width:12px;height:12px;border-radius:50%} .split{gap:0} .split i{width:50%;height:100%;border-radius:0}
    .tours{display:flex;flex-wrap:wrap;gap:.5rem} .ver{text-align:center} .links{gap:0;padding:.4rem 1.1rem} .links a{display:flex;gap:.9rem;align-items:center;min-height:56px;color:var(--text);text-decoration:none;font-weight:600} .links a+a{border-top:1px solid var(--line)} .links ui-icon:last-child{color:var(--muted)}`,
})
export class SettingsPage {
  readonly APK = APK; readonly data = inject(Data); readonly look = inject(Look); readonly pwa = inject(Pwa); readonly s = inject(Session); readonly themes = THEMES; readonly tour = inject(Tour); readonly IDS = IDS; readonly PLACES = PLACES;
  constructor() { this.tour.at('ajustes', inject(DestroyRef)); }
  readonly links = computed(() => [{ url: '/tags', name: 'Tags', icon: 'tags' }, { url: '/recurrentes', name: 'Gastos recurrentes', icon: 'repeat' }, { url: '/presupuestos', name: 'Presupuestos', icon: 'gauge' }, { url: '/ogacount', name: 'Ogacount', icon: 'users' }, { url: '/banco', name: 'Importar del banco', icon: 'landmark' }, { url: '/historico', name: 'Histórico de cambios', icon: 'history' }, { url: '/datos', name: 'Importar y exportar', icon: 'exchange' }, { url: '/cuenta', name: 'Mi cuenta', icon: 'user' }, ...(this.s.user()?.role === 'admin' ? [{ url: '/admin', name: 'Administración', icon: 'shield' }] : [])]);
}
