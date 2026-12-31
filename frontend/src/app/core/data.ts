import { computed, inject, Injectable, signal } from '@angular/core';
import { openEngine, type Change, type Engine } from '@shared/client/engine.js';
import { createScheduler } from '@shared/client/scheduler.js';
import { createSync, SyncError } from '@shared/client/sync.js';
import type { Op } from '@shared/src/ops.js';
import { PREFS_ID } from '@shared/src/schema.js';
import { DEFAULT_ACCOUNT } from '@shared/src/seed.js';
import { balance, tagsOf } from '@shared/src/stats.js';
import { Look } from './look';
import { Session } from './session';

export interface Movement { id: string; type: 'expense' | 'income'; amount: number; date: string; at?: number; tags?: string[] | null; account: string; note?: string | null; rule?: string | null; /** Repartido con Ogacount: el gasto de allí y su total. */ shared?: string | null; whole?: number | null; }
export interface Rule { id: string; type: Movement['type']; amount: number; tags?: string[] | null; account: string; note?: string | null; start: string; unit: 'dia' | 'semana' | 'mes' | 'anio'; every: number; from?: string | null; end?: string | null; paused?: boolean; }
export interface Budget { id: string; tag: string; amount: number; }
export interface Tag { id: string; name: string; kind: 'expense' | 'income'; icon: string; color: string; order?: number; archived?: boolean; }
export interface Account { id: string; name: string; icon: string; color: string; initial?: number; order?: number; archived?: boolean; }
export type SyncState = 'ok' | 'busy' | 'offline' | 'login' | 'old' | 'error';

const byOrder = <T extends { order?: number; name: string }>(l: T[]) => [...l].sort((a, b) => (a.order ?? 1e6) - (b.order ?? 1e6) || a.name.localeCompare(b.name, 'es'));
/** Nombre legible del dispositivo, para el histórico. */
const label = () => {
  const u = navigator.userAgent;
  const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'Dispositivo';
  const web = /Edg\//.test(u) ? 'Edge' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : '';
  return web ? `${os} · ${web}` : os;
};
const send = async (body: unknown) => {
  let r: Response;
  try { r = await fetch('/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new SyncError(0, 'Sin conexión'); }
  return { status: r.status, body: await r.json().catch(() => null) };
};

/** Puerta de la interfaz a los datos: señales para leer y `run` para cambiar. */
@Injectable({ providedIn: 'root' })
export class Data {
  private readonly session = inject(Session); private readonly look = inject(Look);
  private engine?: Engine; private opening?: Promise<void>; private scheduler?: ReturnType<typeof createScheduler>;
  private readonly tick = signal(0);
  private readonly net = signal<{ busy: boolean; error: any }>({ busy: false, error: null });
  private readonly list = <T>(entity: string) => computed(() => { this.tick(); return (this.engine?.all(entity) ?? []) as T[]; });

  /** Todo el dinero es una sola cuenta. Por dentro sigue habiendo cuentas, para leer y deshacer lo antiguo; los traspasos entre ellas no cambian nada, así que no se enseñan. */
  private readonly own = <T extends { type: string }>(l: () => T[]) => computed(() => l().filter((x) => x.type !== 'transfer'));
  readonly movements = this.own(this.list<Movement>('movement')); readonly rules = this.own(this.list<Rule>('rule')); readonly budgets = this.list<Budget>('budget');
  private readonly labels = this.list<Tag>('tag'); private readonly accs = this.list<Account>('account');
  readonly tags = computed(() => byOrder(this.labels()));
  /** Dónde se apunta todo. */
  readonly account = computed(() => { const l = this.accs(); return (l.find((a) => a.id === DEFAULT_ACCOUNT) ?? byOrder(l)[0])?.id ?? ''; });
  /** Lo que había antes del primer movimiento. */
  readonly initial = computed(() => this.accs().reduce((a, x) => a + (x.initial ?? 0), 0));
  balance(until: string) { return balance(this.movements(), until, this.initial()); }
  /** Gastos e ingresos sin ningún tag. */
  readonly untagged = computed(() => { const known = new Set(this.labels().map((t) => t.id)); return this.movements().filter((m) => !tagsOf(m).some((t) => known.has(t))); });
  readonly prefs = computed(() => { this.tick(); return (this.engine?.get(PREFS_ID) ?? {}) as { theme?: string; usage?: boolean; tutorial?: boolean; ogaSince?: string; ogaOff?: string[] }; });
  /** Falso hasta la primera sincronización de un dispositivo nuevo. */
  readonly ready = computed(() => this.accs().length > 0);
  /** Cambios que se están escribiendo en el dispositivo: hasta que terminan, cerrar la aplicación los perdería. */
  readonly saving = signal(0);
  readonly pending = computed(() => { this.tick(); return this.engine?.pending ?? 0; });
  readonly rejected = computed(() => { this.tick(); return this.engine?.rejected ?? 0; });
  readonly notices = computed(() => { this.tick(); return this.engine?.notices ?? 0; });
  readonly canUndo = computed(() => { this.tick(); return this.engine?.canUndo ?? false; });
  readonly canRedo = computed(() => { this.tick(); return this.engine?.canRedo ?? false; });
  readonly state = computed<SyncState>(() => { const { busy, error } = this.net(); return error ? (error.status === 0 ? 'offline' : error.status === 401 ? 'login' : error.status === 426 ? 'old' : 'error') : busy ? 'busy' : 'ok'; });

  /** Abre los datos del usuario actual. Cada usuario tiene su propia base en el dispositivo. */
  open() {
    return (this.opening ??= (async () => {
      const name = `ogaspendio-${this.session.user()!.id}`, channel = 'BroadcastChannel' in window ? new BroadcastChannel(name) : null;
      const engine = (this.engine = await openEngine({ name, channel }));
      const sync = createSync({ engine, label: label(), send, lock: (fn) => (navigator.locks ? (navigator.locks.request(`${name}-sync`, fn) as Promise<void>) : fn()) });
      this.scheduler = createScheduler({ sync: () => sync.sync(), onState: (s) => { this.net.set(s); if (!s.busy) this.repeat(); } });
      engine.subscribe(() => { this.tick.update((n) => n + 1); this.paint(); });
      this.tick.update((n) => n + 1); this.paint();
      addEventListener('online', this.poke); addEventListener('offline', this.poke); addEventListener('focus', this.poke); addEventListener('pageshow', this.poke);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.poke(); });
      navigator.storage?.persist?.().catch(() => {});
      this.poke();
    })());
  }
  private readonly poke = () => { this.scheduler?.now(); };
  sync() { this.poke(); }
  /** Apunta los recurrentes que tocan. Se hace tras cada intento de sincronizar: así, con red, ya se sabe si otro dispositivo los pausó. */
  private repeat() { this.engine?.repeat().then((r) => { if (r) this.poke(); }).catch((e) => console.warn('Recurrentes:', e)); }
  get<T = any>(id: string) { return this.engine?.get(id) as T | null; }
  private async write<T>(fn: () => Promise<T>) { this.saving.update((n) => n + 1); try { return await fn(); } finally { this.saving.update((n) => n - 1); this.paint(); this.poke(); } }
  /** Aplica el tema guardado, salvo que se esté guardando otro: lo que llega de fuera no debe pisar lo que se acaba de elegir. */
  private paint() { const t = this.prefs().theme; if (t && !this.saving()) this.look.set(t); }
  /** `track: false`: «Deshacer» no lo tiene en cuenta. Para lo que también cambia algo fuera de aquí. */
  run(changes: Change[], o: { track?: boolean } = {}) { return this.write(() => this.engine!.run(changes, o)); }
  undo(force = false) { return this.write(() => this.engine!.undo({ force })); }
  redo(force = false) { return this.write(() => this.engine!.redo({ force })); }
  undoGroup(group: string, o: { force?: boolean; ops?: Op[] } = {}) { return this.write(() => this.engine!.undoGroup(group, o)); }
  peek(id: string) { return this.engine?.peek(id); }
  groups(limit: number) { return this.engine!.groups(limit); }
  countOf(group: string) { return this.engine!.countOf(group); }
  problems() { return this.engine!.problems(); }
  dismiss(group: string) { return this.engine!.dismiss(group); }
  seeNotices() { return this.engine!.seeNotices(); }
  get device() { return this.engine?.device ?? ''; }
  setTheme(theme: string) { this.look.set(theme); return this.setPrefs({ theme }); }
  setPrefs(fields: { theme?: string; usage?: boolean; ogaSince?: string; ogaOff?: string[] }) { return this.run([{ do: 'set', entity: 'prefs', id: PREFS_ID, fields }]); }
  /** No lo cambia la persona a propósito: «Deshacer» no debe traerlo de vuelta. */
  tutorialSeen() { return this.write(() => this.engine!.run([{ do: 'set', entity: 'prefs', id: PREFS_ID, fields: { tutorial: true } }], { track: false })); }
  /** Al cerrar sesión: borra los datos de este dispositivo. */
  async wipe() { this.scheduler?.stop(); await this.engine?.destroy(); localStorage.removeItem('ogaspendio.tema'); }
}
