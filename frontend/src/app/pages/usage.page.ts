import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { get } from '../core/api';
import { Toast } from '../core/toast';
import { Topbar } from '../ui/topbar';

interface Speed { n: number; saved: number; savedPct: number; median: number | null; p90: number | null; taps: number | null; }
interface Named { name: string; n: number; pct: number; }
interface Report extends Speed { stages: number | null; people: number; results: Named[]; after: Named[]; devices: (Speed & { name: string })[]; origins: (Speed & { name: string })[]; versions: (Speed & { name: string })[]; paths: { path: string[]; n: number; pct: number; median: number }[]; fields: { name: string; used: number; pct: number; fixed: number }[]; exits: Named[]; }
const NAMES: Record<string, string> = { movil: 'Móvil', tableta: 'Tableta', ordenador: 'Ordenador', inicio: 'Inicio', lista: 'Movimientos', atajo: 'Atajo de teclado', directo: 'Enlace directo', otra: 'Otra pantalla', saved: 'Guardados', cancelled: 'Cancelados', abandoned: 'Abandonados', deleted: 'Borrados', undone: 'Deshechos enseguida', corrected: 'Corregidos enseguida', importe: 'Importe', categoria: 'Tag', varios: 'Varios tags', nota: 'Nota', fecha: 'Fecha', cuenta: 'Cuenta', destino: 'Destino', tipo: 'Tipo', guardar: 'Guardar', nada: 'Sin tocar nada' };

/** Cuánto se tarda en apuntar y por dónde se pasa. Las cifras las calcula el servidor. */
@Component({
  selector: 'page-usage', imports: [Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Uso" back="/admin"/><main class="page"><div class="filters">
      <label class="field"><span>Qué</span><select (change)="mode = $any($event.target).value; load()"><option value="create">Apuntar</option><option value="edit">Modificar</option></select></label>
      <label class="field"><span>Periodo</span><select (change)="days = $any($event.target).value; load()"><option value="7">7 días</option><option value="30" selected>30 días</option><option value="90">90 días</option><option value="180">180 días</option></select></label>
      <label class="field"><span>Dispositivo</span><select (change)="device = $any($event.target).value; load()"><option value="">Todos</option><option value="movil">Móvil</option><option value="tableta">Tableta</option><option value="ordenador">Ordenador</option></select></label></div>
    @if (r(); as d) { @if (!d.n) { <section class="panel"><p class="muted">No hay ningún intento medido con estos filtros.</p></section> } @else {
      <dl class="tiles"><div><dt>Tiempo habitual</dt><dd class="num">{{ sec(d.median) }}</dd><dd class="sub">la mitad tarda menos</dd></div><div><dt>Los más lentos</dt><dd class="num">{{ sec(d.p90) }}</dd><dd class="sub">9 de cada 10 tardan menos</dd></div><div><dt>Toques</dt><dd class="num">{{ d.taps ?? '–' }}</dd><dd class="sub">@if (d.stages) { en {{ d.stages }} pasos{{ mode === 'create' ? '; el objetivo es 3' : '' }} } @else { sin datos }</dd></div><div><dt>Se guardan</dt><dd class="num">{{ pct(d.savedPct) }}</dd><dd class="sub">{{ d.saved }} de {{ d.n }}</dd></div></dl>
      @if (d.n < 30) { <p class="small muted">Son pocos datos ({{ d.n }}): las cifras pueden cambiar mucho.</p> }
      <section class="panel"><h2>Recorridos más habituales</h2><ol>@for (p of d.paths; track $index) { <li><div class="top"><span>{{ path(p.path) }}</span><b class="num">{{ pct(p.pct) }}</b></div><i class="bar" [style.width.%]="p.pct"></i><small>{{ p.n }} {{ p.n === 1 ? 'vez' : 'veces' }} · {{ sec(p.median) }}</small></li> } @empty { <li class="muted">Nada guardado todavía.</li> }</ol></section>
      <section class="panel"><h2>Campos que se usan</h2><ul>@for (f of d.fields; track f.name) { <li><div class="top"><span>{{ label(f.name) }}</span><b class="num">{{ pct(f.pct) }}</b></div><i class="bar" [style.width.%]="f.pct"></i>@if (f.fixed) { <small>{{ f.fixed }} {{ f.fixed === 1 ? 'vez corregido' : 'veces corregido' }} antes de guardar</small> }</li> }</ul></section>
      <section class="panel"><h2>En qué acaba</h2><ul>@for (x of d.results; track x.name) { <li class="top"><span>{{ label(x.name) }}</span><span><b class="num">{{ x.n }}</b> <small>{{ pct(x.pct) }}</small></span></li> }@for (x of d.after; track x.name) { <li class="top"><span>{{ label(x.name) }}</span><span><b class="num">{{ x.n }}</b> <small>{{ pct(x.pct) }} de lo guardado</small></span></li> }</ul>
        @if (d.exits.length) { <h3>Lo último que se tocó antes de dejarlo</h3><ul>@for (x of d.exits; track x.name) { <li class="top"><span>{{ label(x.name) }}</span><span><b class="num">{{ x.n }}</b> <small>{{ pct(x.pct) }}</small></span></li> }</ul> }</section>
      @for (t of tables; track t.key) { <section class="panel"><h2>{{ t.title }}</h2><div class="scroll" tabindex="0" role="region" [attr.aria-label]="t.title"><table><thead><tr><th scope="col">{{ t.col }}</th><th scope="col">Intentos</th><th scope="col">Habitual</th><th scope="col">Lentos</th><th scope="col">Toques</th><th scope="col">Guardan</th></tr></thead><tbody>@for (x of d[t.key]; track x.name) { <tr><th scope="row">{{ label(x.name) }}</th><td>{{ x.n }}</td><td>{{ sec(x.median) }}</td><td>{{ sec(x.p90) }}</td><td>{{ x.taps ?? '–' }}</td><td>{{ pct(x.savedPct) }}</td></tr> }</tbody></table></div></section> }
      <p class="small muted">Datos de {{ d.people }} {{ d.people === 1 ? 'persona' : 'personas' }}. Nunca se guardan importes, notas ni nombres, y el detalle se borra a los 180 días.</p> } }</main>`,
  styles: `.filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6rem} .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem} .tiles div{background:var(--surface);border-radius:var(--r);padding:.9rem 1.1rem;box-shadow:var(--shadow);display:grid;align-content:start} dt,small{color:var(--muted);font-size:.84rem} dd{margin:0;font-size:1.7rem} dd.sub{color:var(--muted);font-size:.84rem} .filters select{padding-inline:.5rem}
    ul,ol{list-style:none;padding:0;display:grid;gap:.7rem} .top{display:flex;justify-content:space-between;gap:1rem} .bar{display:block;height:6px;border-radius:0 4px 4px 0;background:var(--accent);margin:.25rem 0}
    .scroll{overflow-x:auto} table{width:100%;border-collapse:collapse;font-size:.92rem;font-variant-numeric:tabular-nums} th,td{padding:.5rem .4rem;text-align:right;white-space:nowrap;border-top:1px solid var(--line);font-weight:500} thead th{color:var(--muted);border:0;font-size:.84rem} th:first-child{text-align:left;padding-left:0}`,
})
export class UsagePage {
  private readonly toast = inject(Toast); readonly r = signal<Report | null>(null); mode = 'create'; days = '30'; device = ''; private n = 0;
  readonly tables = [{ key: 'devices', title: 'Por dispositivo', col: 'Dispositivo' }, { key: 'origins', title: 'Desde dónde se abre', col: 'Pantalla' }, { key: 'versions', title: 'Por versión', col: 'Versión' }] as const;
  constructor() { this.load(); }
  /** Si se cambian los filtros deprisa, solo cuenta la última respuesta. */
  load() { const n = ++this.n; return this.toast.try(async () => { const r = await get<Report>(`/admin/usage?days=${this.days}&mode=${this.mode}${this.device ? `&device=${this.device}` : ''}`); if (n === this.n) this.r.set(r); }); }
  label(k: string) { return NAMES[k] ?? k; }
  path(p: string[]) { return p.map((k) => this.label(k)).join(' → ') || 'Sin pasos'; }
  sec(ms: number | null) { return ms === null ? '–' : `${(ms / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} s`; }
  pct(n: number) { return `${n.toLocaleString('es-ES')} %`; }
}
