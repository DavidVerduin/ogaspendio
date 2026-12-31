import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { format, today } from '@shared/src/dates.js';
import { exportCsv, planImport } from '@shared/src/exchange.js';
import { euros } from '@shared/src/format.js';
import { MAX_GROUP } from '@shared/src/ops.js';
import { Data } from '../core/data';
import { Files, native } from '../core/native';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

/** Importar de Monefy (o de una copia propia) y exportar. Antes de importar se enseña qué va a pasar; después se deshace de una vez. */
@Component({
  selector: 'page-exchange', imports: [Topbar, Icon, RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar heading="Importar y exportar" back="/ajustes"/><main class="page">
    <section class="panel"><h2>Importar</h2><p class="muted">En Monefy: menú, «Exportar a archivo». Elige aquí el fichero CSV. También vale uno exportado desde esta aplicación. Los de Revolut e ING van en <a routerLink="/banco">Importar del banco</a>.</p>
      <label class="btn file" [class.primary]="!text()"><ui-icon name="exchange"/>{{ text() ? 'Elegir otro fichero' : 'Elegir fichero CSV' }}<input class="sr" type="file" accept=".csv,text/csv,text/plain" (change)="read($any($event.target))"></label>
      @if (error(); as e) { <p class="error" role="alert">{{ e }}</p> }
      @if (text() && !data.ready()) { <p role="status">{{ data.state() === 'ok' || data.state() === 'busy' ? 'Preparando tus movimientos, para no repetir ninguno…' : 'La primera vez hace falta conexión, para no repetir lo que ya tengas apuntado.' }}</p> }
      @if (plan(); as p) { <div class="plan" role="status"><p><b>{{ p.count }} {{ p.count === 1 ? 'movimiento nuevo' : 'movimientos nuevos' }}</b>@if (p.from) {, del {{ day(p.from) }} al {{ day(p.to) }} }</p>
          <dl><div><dt>Gastos</dt><dd>{{ euros(p.expense) }}</dd></div><div><dt>Ingresos</dt><dd>{{ euros(p.income) }}</dd></div></dl>
          @if (p.newTags; as n) { <p class="small">{{ n === 1 ? 'Se creará 1 tag.' : 'Se crearán ' + n + ' tags.' }}</p> } @if (p.transfers; as n) { <p class="small">{{ n === 1 ? '1 traspaso entre cuentas no entra: no cambia' : n + ' traspasos entre cuentas no entran: no cambian' }} cuánto tienes.</p> } @if (p.already) { <p class="small">{{ p.already }} ya {{ p.already === 1 ? 'estaba importado' : 'estaban importados' }}: no se {{ p.already === 1 ? 'repite' : 'repiten' }}.</p> }
          @if (p.currencies.length > 1) { <p class="small warn">Hay varias monedas ({{ p.currencies.join(', ') }}). Los importes se guardarán sin convertir.</p> }
          @if (p.problems.length) { <details><summary>{{ p.problems.length }} {{ p.problems.length === 1 ? 'fila no se puede leer' : 'filas no se pueden leer' }} y no se {{ p.problems.length === 1 ? 'importará' : 'importarán' }}</summary><ul>@for (x of p.problems.slice(0, 20); track x.line) { <li>Línea {{ x.line }}: {{ x.error }}</li> }</ul></details> }
          @if (p.ambiguous) { <fieldset><legend>¿Cómo están escritas las fechas?</legend><label class="check"><input type="radio" name="o" [checked]="dayFirst()" (change)="dayFirst.set(true)">Día/mes/año</label><label class="check"><input type="radio" name="o" [checked]="!dayFirst()" (change)="dayFirst.set(false)">Mes/día/año</label></fieldset> }</div>
        @if (p.changes.length) { <button class="btn primary" type="button" [disabled]="busy()" (click)="apply()">{{ busy() ? 'Importando…' : 'Importar' }}</button> } }</section>
    <section class="panel"><h2>Exportar</h2><p class="muted">Un CSV con todos tus movimientos. Se abre con Excel o LibreOffice y se puede volver a importar.</p><button class="btn" type="button" [disabled]="!data.movements().length" (click)="save()">Exportar {{ data.movements().length }} {{ data.movements().length === 1 ? 'movimiento' : 'movimientos' }}</button></section></main>`,
  styles: `.file{position:relative} .file:focus-within{outline:3px solid var(--accent);outline-offset:2px} .plan{display:grid;gap:.6rem;background:var(--raised);border-radius:14px;padding:1rem} dl{display:flex;gap:2rem} dt{font-size:.86rem;color:var(--muted)} dd{margin:0;font-weight:700} ul{padding-left:1.2rem;font-size:.88rem;margin-top:.4rem} fieldset{border:0;padding:0} .warn{color:var(--warn)} summary{min-height:32px;cursor:pointer}`,
})
export class ExchangePage {
  readonly data = inject(Data); private readonly toast = inject(Toast); private readonly undo = inject(Undo); private readonly router = inject(Router); readonly euros = euros;
  readonly text = signal(''); readonly dayFirst = signal(true); readonly busy = signal(false);
  private readonly result = computed(() => {
    if (!this.text() || !this.data.ready()) return { plan: null, error: '' };
    try {
      const plan = planImport(this.text(), { tags: this.data.tags(), account: this.data.account(), opening: this.data.initial(), dayFirst: this.dayFirst(), state: (id) => (this.data.get(id) ? 'alive' : this.data.peek(id) ? 'deleted' : null) });
      return plan.changes.length > MAX_GROUP ? { plan: null, error: `Son demasiados movimientos para una sola vez (máximo ${MAX_GROUP}). Divide el fichero.` } : { plan, error: '' };
    } catch (e: any) { return { plan: null, error: e.message as string }; }
  });
  readonly plan = computed(() => this.result().plan); readonly error = computed(() => this.result().error);
  day(d: string) { return format(d, { day: 'numeric', month: 'short', year: 'numeric' }); }
  async read(el: HTMLInputElement) {
    const f = el.files?.[0]; el.value = ''; if (!f) return; const b = await f.arrayBuffer(), s = new TextDecoder().decode(b);
    this.dayFirst.set(true); this.text.set((s.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(b) : s) || ' '); // Excel guarda a veces en la codificación antigua
  }
  async apply() {
    const p = this.plan(); if (!p || this.busy()) return; this.busy.set(true);
    const ok = await this.toast.try(async () => { await this.data.run(p.changes); return true; }); this.busy.set(false);
    if (ok) { this.undo.done(`${p.count} ${p.count === 1 ? 'movimiento importado' : 'movimientos importados'}`); this.text.set(''); void this.router.navigateByUrl('/movimientos'); }
  }
  save() {
    if (native) return void this.toast.try(async () => { const { saved } = await Files.save({ name: `ogaspendio-${today()}.csv`, type: 'text/csv', text: exportCsv(this.data.movements(), this.data.tags()) }); if (saved) this.toast.show('Guardado'); });
    const url = URL.createObjectURL(new Blob([exportCsv(this.data.movements(), this.data.tags())], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = `ogaspendio-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
