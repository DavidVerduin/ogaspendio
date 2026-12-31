import { inject, Injectable } from '@angular/core';
import { euros } from '@shared/src/format.js';
import type { Op } from '@shared/src/ops.js';
import { get } from './api';
import { Data } from './data';
import { Toast } from './toast';
import { Usage } from './usage';

const FIELDS: Record<string, string> = { amount: 'Importe', date: 'Fecha', tags: 'Tags', tag: 'Tag', account: 'Cuenta', toAccount: 'Cuenta de destino', note: 'Nota', type: 'Tipo', name: 'Nombre', color: 'Color', icon: 'Icono', archived: 'Archivado', initial: 'Saldo inicial', order: 'Orden', kind: 'Tipo', theme: 'Tema', usage: 'Medición de uso', tutorial: 'Tutorial visto', tours: 'Tutoriales vistos', start: 'Desde', from: 'Apuntar desde', end: 'Hasta', unit: 'Se repite cada', every: 'Cada cuántos', paused: 'En pausa', rule: 'Recurrente', whole: 'Total repartido', shared: 'Repartido en Ogacount', ogaAccount: 'Cuenta para Ogacount', ogaSince: 'Ogacount desde', ogaOff: 'Grupos que no se traen' };
export const fieldName = (f: string) => FIELDS[f] ?? f;

/** Deshacer y rehacer con su aviso. Si pisaría un cambio posterior, enseña los dos valores y pregunta. */
@Injectable({ providedIn: 'root' })
export class Undo {
  private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly usage = inject(Usage);
  /** Aviso tras un cambio, con el botón para deshacerlo. */
  done(text: string) { this.toast.show(text, false, { name: 'Deshacer', run: () => this.undo() }); }
  undo() { return this.step('undo', 'Deshecho', { name: 'Rehacer', run: () => this.redo() }); }
  redo() { return this.step('redo', 'Rehecho', { name: 'Deshacer', run: () => this.undo() }); }
  private step(what: 'undo' | 'redo', text: string, action: { name: string; run: () => void }) {
    return this.toast.try(async () => {
      let r = await this.data[what]();
      if (!r.done && r.clash.length && confirm(this.question(r.clash))) r = await this.data[what](true);
      if (r.done) { if (what === 'undo') this.usage.undone(r.of); this.toast.show(text, false, action); } else if (!r.clash.length) this.toast.show('No hay nada más');
    });
  }
  /** Deshace un grupo del histórico, sea de quien sea. Si aquí no está entero, pide sus operaciones al servidor. */
  async group(x: { group: string; count: number }) {
    return this.toast.try(async () => {
      const ops = (await this.data.countOf(x.group)) === x.count ? undefined : (await get<{ ops: Op[] }>(`/history/${x.group}`)).ops;
      let r = await this.data.undoGroup(x.group, { ops });
      if (!r.done && r.clash.length && confirm(this.question(r.clash))) r = await this.data.undoGroup(x.group, { ops, force: true });
      if (r.done) { this.usage.undone(x.group); this.done('Deshecho'); } else if (!r.clash.length) this.toast.show('Ya no hay nada que deshacer');
      return r.done;
    });
  }
  question(clash: { field: string; current: any; target: any }[]) {
    return `Esto se cambió después:\n${clash.map((c) => `• ${fieldName(c.field)}: ahora ${this.value(c.field, c.current)}, quedaría ${this.value(c.field, c.target)}`).join('\n')}\n¿Deshacer de todas formas?`;
  }
  /** Nombres de uno o varios tags, aunque se hayan borrado. */
  names(ids?: string | string[] | null) { return [ids ?? []].flat().map((id) => this.data.peek(id)?.name).filter(Boolean).join(', '); }
  value(field: string, v: any): string {
    if (v === null || v === undefined || v === '' || v.length === 0) return '(vacío)';
    if (['amount', 'initial', 'whole'].includes(field)) return euros(v);
    if (field === 'shared') return 'sí'; if (field === 'ogaOff') return String(v.length);
    if (field === 'tags' || field === 'tag') return this.names(v) || '(borrado)';
    if (['account', 'toAccount', 'ogaAccount'].includes(field)) return this.data.get(v)?.name ?? '(borrada)';
    if (['date', 'start', 'from', 'end', 'ogaSince'].includes(field)) return v.split('-').reverse().join('/');
    if (typeof v === 'boolean') return v ? 'sí' : 'no';
    if (field === 'type' || field === 'kind') return ({ expense: 'gasto', income: 'ingreso', transfer: 'transferencia' } as Record<string, string>)[v] ?? v;
    if (field === 'unit') return ({ dia: 'día', mes: 'mes', semana: 'semana', anio: 'año' } as Record<string, string>)[v] ?? v;
    return String(v);
  }
}
