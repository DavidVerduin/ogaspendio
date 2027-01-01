import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { today } from '@shared/src/dates.js';
import { canShare, linkOf, planSync, release, type Remote, settle, sharedByMe, splitLink, titleOf } from '@shared/src/ogacount.js';
import { tagsOf } from '@shared/src/stats.js';
import { ApiError, del, get, post } from './api';
import { Data, Movement } from './data';
import { Session } from './session';
import { Toast } from './toast';
import { Undo } from './undo';

export interface OgaGroup { id: string; name: string; archived: boolean; ready: boolean; }
export interface OgaMembers { me: string; name: string; archived: boolean; members: { id: string; name: string; weight: number }[]; }
interface Done { movement: string; expense: string; total: number; share: number; }
/** Cada cuánto se trae solo, como mucho. */
const AGAIN_AFTER = 5 * 60_000;
/** Los envíos van por partes: uno muy largo podría cortarse a medias. */
const CHUNK = 50;
const parts = <T>(l: T[]) => Array.from({ length: Math.ceil(l.length / CHUNK) }, (_, i) => l.slice(i * CHUNK, (i + 1) * CHUNK));

/** Ogacount, siempre a través del servidor. Necesita conexión: el resto de la aplicación no depende de esto. */
@Injectable({ providedIn: 'root' })
export class Ogacount {
  private readonly data = inject(Data); private readonly session = inject(Session); private readonly router = inject(Router); private readonly toast = inject(Toast); private readonly undo = inject(Undo);
  /** Con qué nombre se ha entrado allí. `undefined`: aún no se sabe; `null`: sin conectar. */
  readonly name = signal<string | null | undefined>(undefined);
  /** Cómo se sincroniza. Va con los ajustes de la persona: vale para todos sus dispositivos. Sin `ogaSince`, aún no se ha elegido nada. */
  readonly since = computed(() => this.data.prefs().ogaSince ?? null); readonly off = computed(() => new Set(this.data.prefs().ogaOff ?? []));
  readonly syncing = signal(false);
  /** Gastos de allí que se borraron aquí: no se traen solos. */
  readonly hidden = signal(0);

  /** Un 409 es siempre lo mismo: falta conectar. */
  private async call<T>(fn: () => Promise<T>) { try { return await fn(); } catch (e) { if (e instanceof ApiError && e.status === 409) this.name.set(null); throw e; } }
  async load() { this.name.set((await get<{ name: string | null }>('/ogacount')).name); }
  async connect(username: string, password: string) { this.name.set((await post<{ name: string }>('/ogacount/session', { username, password })).name); }
  async disconnect() { await del('/ogacount/session'); this.name.set(null); }
  groups() { return this.call(async () => (await get<{ groups: OgaGroup[] }>('/ogacount/groups')).groups); }
  group(id: string) { return this.call(() => get<OgaMembers>(`/ogacount/groups/${id}`)); }

  can(m: Movement) { return canShare(m); }
  /** Lo repartí yo desde aquí: se puede volver atrás. */
  mine(m: Movement) { return sharedByMe(m, this.session.user()!.id); }
  title(m: Movement) { return titleOf(m.note, tagsOf(m).flatMap((id) => this.data.tags().find((t) => t.id === id)?.name ?? [])); }

  /** Reparte y deja aquí solo mi parte. Si algo falla a mitad, lo ya repartido queda apuntado antes de avisar. */
  async share(group: string, members: string[] | null, moves: Movement[], title?: string) {
    const done: Done[] = []; let error: unknown = null;
    for (const l of parts(moves)) try {
      const r = await this.call(() => post<{ done: Done[]; error: string | null }>(`/ogacount/groups/${group}/expenses`, { members, items: l.map((m) => ({ movement: m.id, title: title?.trim() || this.title(m), date: m.date, amount: m.amount })) }));
      done.push(...r.done); if (r.error) { error = new Error(r.error); break; }
    } catch (e) { error = e; break; }
    const by = new Map(moves.map((m) => [m.id, m])), changes = done.flatMap((d) => settle(by.get(d.movement)!, linkOf(group, d.expense), d));
    if (changes.length) await this.data.run(changes, { track: false });
    if (error) throw done.length ? new Error(`Repartidos ${done.length} de ${moves.length}. ${(error as Error).message}`) : error;
    return { count: done.length, mine: done.reduce((a, d) => a + d.share, 0) };
  }
  /** Deja lo de aquí como está en Ogacount y, si llega algo nuevo, lleva a ponerle tags. `again`: también lo que se borró aquí. */
  async sync(again = false) {
    if (this.syncing()) return; if (!this.since()) { await this.router.navigateByUrl('/ogacount'); return; } this.syncing.set(true);
    const r = await this.toast.try(() => this.bring(again)); this.syncing.set(false); if (!r) { if (this.name() === null) await this.router.navigateByUrl('/ogacount'); return; }
    this.hidden.set(r.hidden); const text = this.told(r);
    if (r.lost.length) this.toast.show(`No se ha podido leer: ${r.lost.join(', ')}`, true);
    if (text) this.undo.done(`Ogacount: ${text}`); else if (!r.lost.length) this.toast.show('Ya estaba todo al día con Ogacount'); if (r.added) await this.router.navigateByUrl('/etiquetar');
  }
  /**
   * Lo mismo sin pulsar nada, al abrir la aplicación o volver a ella. No cambia de pantalla ni cuenta los fallos: lo que no llegue hoy llega la próxima vez.
   * Quien llama tiene que haberse puesto antes al día con este servidor: si no, lo puesto en otro dispositivo se podría pisar.
   */
  async auto() {
    if (this.syncing() || !this.since() || Date.now() - this.last() < AGAIN_AFTER) return; this.syncing.set(true);
    try {
      if (this.name() === undefined) await this.load(); if (!this.name()) return;
      const text = this.told(await this.bring(false)); if (text) this.undo.done(`Ogacount: ${text}`);
    } catch { /* se intentará otra vez */ } finally { this.syncing.set(false); }
  }
  private readonly key = () => `ogaspendio.ogacount.${this.session.user()!.id}`;
  private last() { return Number(localStorage.getItem(this.key())) || 0; }
  private told(r: { added: number; updated: number; removed: number }) { const n = (k: number, one: string, many: string) => (k ? [`${k} ${k === 1 ? one : many}`] : []); return [...n(r.added, 'gasto nuevo', 'gastos nuevos'), ...n(r.updated, 'actualizado', 'actualizados'), ...n(r.removed, 'borrado', 'borrados')].join(', '); }
  private async bring(again: boolean) {
      const groups: { group: string; expenses: Remote[] }[] = [], lost: string[] = [];
      for (const g of (await this.groups()).filter((x) => x.ready && !this.off().has(x.id))) try { groups.push({ group: g.id, expenses: (await this.call(() => get<{ expenses: Remote[] }>(`/ogacount/groups/${g.id}/expenses`))).expenses }); }
        catch (e) { if (e instanceof ApiError && [403, 404, 422].includes(e.status)) lost.push(g.name); else throw e; } // de un grupo del que se ha salido no hay nada que traer; los demás, sí
      const p = planSync(groups, { user: this.session.user()!.id, movements: this.data.movements(), known: (id) => Boolean(this.data.peek(id)), account: this.data.account(), since: this.since()!, at: Date.now(), again });
      if (p.changes.length) await this.data.run(p.changes); localStorage.setItem(this.key(), String(Date.now())); return { ...p, lost };
  }
  setSync(x: { ogaSince?: string; ogaOff?: string[] }) { return this.data.setPrefs(x); }
  /** Al elegir por primera vez se propone el mes en curso: traer años enteros repetiría lo que ya se apuntó a mano. */
  readonly suggested = `${today().slice(0, 8)}01`;
  /** Los borra allí y aquí vuelven a ser enteros. */
  async unshare(moves: Movement[]) {
    const groups = new Map<string, Movement[]>(); for (const m of moves.filter((x) => this.mine(x))) { const { group } = splitLink(m.shared); groups.set(group, [...(groups.get(group) ?? []), m]); }
    for (const [group, all] of groups) for (const l of parts(all)) {
      const r = await this.call(() => post<{ done: string[]; error: string | null }>(`/ogacount/groups/${group}/remove`, { expenses: l.map((m) => splitLink(m.shared).expense) })), gone = new Set(r.done), back = l.filter((m) => gone.has(splitLink(m.shared).expense));
      if (back.length) await this.data.run(back.map(release), { track: false }); if (r.error) throw new Error(r.error);
    }
  }
}
