import { inject, Injectable, signal } from '@angular/core';
import { canShare, linkOf, release, settle, sharedByMe, splitLink, titleOf } from '@shared/src/ogacount.js';
import { tagsOf } from '@shared/src/stats.js';
import { ApiError, del, get, post } from './api';
import { Data, Movement } from './data';
import { Session } from './session';

export interface OgaGroup { id: string; name: string; archived: boolean; ready: boolean; }
export interface OgaMembers { me: string; name: string; archived: boolean; members: { id: string; name: string; weight: number }[]; }
interface Done { movement: string; expense: string; total: number; share: number; }
/** Los envíos van por partes: uno muy largo podría cortarse a medias. */
const CHUNK = 50;
const parts = <T>(l: T[]) => Array.from({ length: Math.ceil(l.length / CHUNK) }, (_, i) => l.slice(i * CHUNK, (i + 1) * CHUNK));

/** Ogacount, siempre a través del servidor. Necesita conexión: el resto de la aplicación no depende de esto. */
@Injectable({ providedIn: 'root' })
export class Ogacount {
  private readonly data = inject(Data); private readonly session = inject(Session);
  /** Con qué nombre se ha entrado allí. `undefined`: aún no se sabe; `null`: sin conectar. */
  readonly name = signal<string | null | undefined>(undefined);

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
  /** Los borra allí y aquí vuelven a ser enteros. */
  async unshare(moves: Movement[]) {
    const groups = new Map<string, Movement[]>(); for (const m of moves.filter((x) => this.mine(x))) { const { group } = splitLink(m.shared); groups.set(group, [...(groups.get(group) ?? []), m]); }
    for (const [group, all] of groups) for (const l of parts(all)) {
      const r = await this.call(() => post<{ done: string[]; error: string | null }>(`/ogacount/groups/${group}/remove`, { expenses: l.map((m) => splitLink(m.shared).expense) })), gone = new Set(r.done), back = l.filter((m) => gone.has(splitLink(m.shared).expense));
      if (back.length) await this.data.run(back.map(release), { track: false }); if (r.error) throw new Error(r.error);
    }
  }
}
