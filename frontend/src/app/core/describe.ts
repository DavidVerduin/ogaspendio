import { inject, Injectable } from '@angular/core';
import { euros } from '@shared/src/format.js';
import type { Op } from '@shared/src/ops.js';
import { Data } from './data';
import { fieldName, Undo } from './undo';

const DONE: Record<string, [string, string]> = { create: ['creado', 'creada'], edit: ['modificado', 'modificada'], delete: ['borrado', 'borrada'], restore: ['recuperado', 'recuperada'] };
const NOUN: Record<string, [string, string, 0 | 1]> = { movement: ['movimiento', 'movimientos', 0], category: ['categoría', 'categorías', 1], account: ['cuenta', 'cuentas', 1], prefs: ['ajuste', 'ajustes', 0], rule: ['recurrente', 'recurrentes', 0], budget: ['presupuesto', 'presupuestos', 0] };
/** Pone en palabras los cambios del histórico. */
@Injectable({ providedIn: 'root' })
export class Describe {
  private readonly data = inject(Data); private readonly undo = inject(Undo);
  title(ops: Op[], count: number): string {
    const [o] = ops;
    if (count > 1 && o.entity === 'rule' && o.kind === 'create' && ops.slice(1).every((x) => x.after['rule'] === o.entityId)) return `${this.title([o], 1)}, con ${count - 1} ${count === 2 ? 'movimiento' : 'movimientos'}`;
    if (count > 1) { const same = ops.every((x) => x.entity === o.entity && x.kind === o.kind), n = NOUN[o.entity]; return same && n ? `${count} ${n[1]} ${DONE[o.kind][n[2]]}s` : `${count} cambios a la vez`; }
    const f = { ...this.data.peek(o.entityId), ...o.after };
    if (o.entity === 'movement') {
      const what = { expense: 'Gasto', income: 'Ingreso', transfer: 'Transferencia' }[f['type'] as string] ?? 'Movimiento', cat = f['category'] ? this.data.peek(f['category'])?.name : null, g = what === 'Transferencia' ? 1 : 0;
      return o.kind === 'edit' ? `${what}${cat ? ` de ${cat}` : ''} ${DONE['edit'][g]}` : `${what} de ${euros(f['amount'] ?? 0)}${cat ? ` en ${cat}` : ''}${o.kind === 'create' ? '' : ` ${DONE[o.kind][g]}`}`;
    }
    if (o.entity === 'prefs') return 'Ajustes modificados';
    const n = NOUN[o.entity] ?? ['dato', 'datos', 0], name = f['name'] ?? (f['category'] ? this.data.peek(f['category'])?.name : null); return `${n[0][0].toUpperCase()}${n[0].slice(1)}${name ? ` «${name}»` : ''} ${DONE[o.kind][n[2]]}`;
  }
  /** «Importe: 12,00 € → 15,00 €», una línea por campo. */
  lines(ops: Op[], count: number) { return count === 1 && ops[0].kind === 'edit' ? Object.keys(ops[0].after).map((k) => `${fieldName(k)}: ${this.undo.value(k, ops[0].before[k])} → ${this.undo.value(k, ops[0].after[k])}`) : []; }
}
