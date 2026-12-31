import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { plain } from '@shared/src/search.js';
import { tagsOf } from '@shared/src/stats.js';
import { Data, Tag } from '../core/data';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { ColorIcon } from '../ui/color-icon';
import { Icon } from '../ui/icon';
import { LookPicker } from '../ui/look-picker';
import { Topbar } from '../ui/topbar';

/** Crear o cambiar un tag. */
@Component({
  selector: 'page-tag', imports: [Topbar, Icon, ColorIcon, LookPicker], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (ready()) { <ui-topbar [heading]="id() ? 'Tag' : type() === 'income' ? 'Nuevo tag de ingreso' : 'Nuevo tag de gasto'" back="/tags"/><main class="page"><form class="panel" (submit)="$event.preventDefault(); save()">
      <div class="row"><color-icon [icon]="icon()" [color]="color()"/><label class="field grow"><span>Nombre</span><input [value]="name()" (input)="name.set($any($event.target).value)" maxlength="40" required autocomplete="off" enterkeyhint="done"></label></div>
      <look-picker [(color)]="color" [(icon)]="icon"/><button class="btn primary">Guardar</button></form>
      @if (id()) { <button class="btn danger" type="button" (click)="remove()"><ui-icon [name]="used() || ruled() ? 'archive' : 'trash'"/>{{ used() || ruled() ? 'Archivar' : 'Borrar' }}</button>@if (used()) { <p class="small muted">Tiene {{ used() }} {{ used() === 1 ? 'movimiento' : 'movimientos' }}. Al archivarlo deja de salir al apuntar y ellos lo conservan.</p> } @else if (ruled()) { <p class="small muted">Lo usa un gasto recurrente. Al archivarlo deja de salir al apuntar.</p> } }</main> }`,
})
export class TagPage implements OnInit {
  private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly undo = inject(Undo); private readonly location = inject(Location);
  readonly id = input<string>(); readonly kind = input<string>(); readonly ready = signal(false); readonly type = signal<'expense' | 'income'>('expense'); readonly name = signal(''); readonly icon = signal('shapes'); readonly color = signal('#4a7fd6');
  readonly used = computed(() => this.data.movements().filter((m) => tagsOf(m).includes(this.id()!)).length);
  /** Lo usa un recurrente: si se borrara, lo siguiente que apuntase se quedaría sin él. */
  readonly ruled = computed(() => this.data.rules().some((r) => tagsOf(r).includes(this.id()!)));
  ngOnInit() {
    const c = this.id() ? this.data.get<Tag>(this.id()!) : null;
    if (this.id() && !c) { this.toast.show('Ese tag ya no existe', true); this.location.back(); return; }
    if (c) { this.type.set(c.kind); this.name.set(c.name); this.icon.set(c.icon); this.color.set(c.color); } else this.type.set(this.kind() === 'ingreso' ? 'income' : 'expense');
    this.ready.set(true);
  }
  async save() {
    const name = this.name().trim(), same = this.data.tags().filter((c) => c.kind === this.type()); if (!name) return;
    if (same.some((c) => c.id !== this.id() && plain(c.name) === plain(name))) { this.toast.show('Ya hay un tag con ese nombre', true); return; }
    const f = { name, icon: this.icon(), color: this.color() };
    if (await this.toast.try(async () => { await this.data.run([this.id() ? { do: 'edit', id: this.id()!, changes: f } : { do: 'create', entity: 'tag', fields: { ...f, kind: this.type(), order: Math.max(-1, ...same.map((c) => c.order ?? 0)) + 1, archived: false } }]); return true; })) { this.undo.done('Tag guardado'); this.location.back(); }
  }
  async remove() {
    const used = this.used() || this.ruled();
    if (await this.toast.try(async () => { await this.data.run([used ? { do: 'edit', id: this.id()!, changes: { archived: true } } : { do: 'delete', id: this.id()! }]); return true; })) { this.undo.done(used ? 'Tag archivado' : 'Tag borrado'); this.location.back(); }
  }
}
