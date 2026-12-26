import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { centsOf, decimalOf } from '@shared/src/exchange.js';
import { MAX_AMOUNT } from '@shared/src/schema.js';
import { plain } from '@shared/src/search.js';
import { Account, Data } from '../core/data';
import { Toast } from '../core/toast';
import { Undo } from '../core/undo';
import { CatIcon } from '../ui/cat-icon';
import { Icon } from '../ui/icon';
import { LookPicker } from '../ui/look-picker';
import { Topbar } from '../ui/topbar';

/** Crear o cambiar una cuenta. */
@Component({
  selector: 'page-wallet', imports: [Topbar, Icon, CatIcon, LookPicker], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (ready()) { <ui-topbar [heading]="id() ? 'Cuenta' : 'Nueva cuenta'" back="/cuentas"/><main class="page"><form class="panel" (submit)="$event.preventDefault(); save()">
      <div class="row"><cat-icon [icon]="icon()" [color]="color()"/><label class="field grow"><span>Nombre</span><input [value]="name()" (input)="name.set($any($event.target).value)" maxlength="40" required autocomplete="off"></label></div>
      <label class="field"><span>Saldo inicial (€)</span><input [value]="initial()" (input)="initial.set($any($event.target).value)" placeholder="0,00" autocomplete="off"></label><p class="small muted">Lo que había antes del primer movimiento. Puede ser negativo, como en una tarjeta de crédito.</p>
      <look-picker [(color)]="color" [(icon)]="icon"/><button class="btn primary">Guardar</button></form>
      @if (id() && !old()) { <button class="btn danger" type="button" [disabled]="only()" (click)="remove()"><ui-icon [name]="used() || ruled() ? 'archive' : 'trash'"/>{{ used() || ruled() ? 'Archivar' : 'Borrar' }}</button>
        <p class="small muted">{{ only() ? 'Es la única cuenta en uso: hace falta al menos una.' : used() ? 'Tiene ' + used() + (used() === 1 ? ' movimiento' : ' movimientos') + '. Al archivarla deja de salir al apuntar y ellos la conservan.' : ruled() ? 'La usa un gasto recurrente. Al archivarla deja de salir al apuntar.' : 'No tiene movimientos.' }}</p> }</main> }`,
})
export class WalletPage implements OnInit {
  private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly undo = inject(Undo); private readonly location = inject(Location);
  readonly id = input<string>(); readonly ready = signal(false); readonly name = signal(''); readonly icon = signal('wallet'); readonly color = signal('#4a7fd6'); readonly initial = signal(''); readonly old = signal(false);
  readonly used = computed(() => this.data.movements().filter((m) => m.account === this.id() || m.toAccount === this.id()).length); readonly only = computed(() => this.data.accounts().filter((a) => !a.archived).length <= 1);
  /** La usa un recurrente: si se borrara, lo siguiente que apuntase se quedaría sin ella. */
  readonly ruled = computed(() => this.data.rules().some((r) => r.account === this.id() || r.toAccount === this.id()));
  ngOnInit() {
    const a = this.id() ? this.data.get<Account>(this.id()!) : null;
    if (this.id() && !a) { this.toast.show('Esa cuenta ya no existe', true); this.location.back(); return; }
    if (a) { const n = a.initial ?? 0, abs = Math.abs(n); this.name.set(a.name); this.icon.set(a.icon); this.color.set(a.color); this.old.set(Boolean(a.archived)); this.initial.set(n ? `${n < 0 ? '-' : ''}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}` : ''); }
    this.ready.set(true);
  }
  async save() {
    const name = this.name().trim(), all = this.data.accounts(), text = this.initial().trim(), initial = text ? centsOf(text, decimalOf([text])) : 0; if (!name) return;
    if (initial === null || Math.abs(initial) > MAX_AMOUNT) { this.toast.show('El saldo inicial no es un importe válido', true); return; }
    if (all.some((a) => a.id !== this.id() && plain(a.name) === plain(name))) { this.toast.show('Ya hay una cuenta con ese nombre', true); return; }
    const f = { name, icon: this.icon(), color: this.color(), initial };
    if (await this.toast.try(async () => { await this.data.run([this.id() ? { do: 'edit', id: this.id()!, changes: f } : { do: 'create', entity: 'account', fields: { ...f, order: Math.max(-1, ...all.map((a) => a.order ?? 0)) + 1, archived: false } }]); return true; })) { this.undo.done('Cuenta guardada'); this.location.back(); }
  }
  async remove() {
    const used = this.used() || this.ruled();
    if (await this.toast.try(async () => { await this.data.run([used ? { do: 'edit', id: this.id()!, changes: { archived: true } } : { do: 'delete', id: this.id()! }]); return true; })) { this.undo.done(used ? 'Cuenta archivada' : 'Cuenta borrada'); this.location.back(); }
  }
}
