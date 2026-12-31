/**
 * Datos en el dispositivo. La interfaz lee de memoria y escribe aquí; nunca espera a la red.
 * Cada cambio guarda en UNA transacción el dato, la operación, su sitio en la cola de envío y la pila de deshacer.
 */
import { createClock, deviceOf, RULE_DEVICE } from '../src/hlc.js';
import { applyOp, createOp, deleteOp, editOp, invert, isAlive, restoreOp, validateOp, view } from '../src/ops.js';
import { summarize } from '../src/history.js';
import { pendingRepeats, repeatFields, repeatId, repeatStamp } from '../src/repeat.js';
import { today } from '../src/dates.js';
import { upgradeConflicts, upgradeOp, upgradeRec } from '../src/upgrade.js';
import { openDb, req } from './db.js';

/** @typedef {import('../src/ops.js').Op} Op */
/** @typedef {import('../src/ops.js').Rec} Rec */
/** @typedef {import('../src/ops.js').Conflict} Conflict */
/** @typedef {{ do: 'create', entity: string, id?: string, fields: Record<string, any> } | { do: 'set', entity: string, id: string, fields: Record<string, any> } | { do: 'edit', id: string, changes: Record<string, any> } | { do: 'delete', id: string } | { do: 'restore', id: string } | { do: 'repeat', rule: string, date: string }} Change */
/** @typedef {{ op: Op, id: string, group: string, entityId: string, stamp: string, status: 'pending' | 'synced' | 'rejected', seq: number | null, conflicts: Conflict[], error: string | null }} Entry */
/** @typedef {{ n?: number, group: string, ops: Op[] }} Queued */
/** @typedef {{ field: string, current: any, target: any, id: string }} Clash */
/** @typedef {import('./db.js').Stores} Stores */

const ALL = ['meta', 'recs', 'server', 'ops', 'queue'];
const KEEP = 100;

export const randomId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24);

/** Versión de la base del dispositivo. */
const DB_VERSION = 2;
/** @param {IDBDatabase} db @param {number} from @param {IDBTransaction} tx */
function upgrade(db, from, tx) {
  if (from < 1) {
    db.createObjectStore('meta');
    db.createObjectStore('recs', { keyPath: 'id' });
    db.createObjectStore('server', { keyPath: 'id' });
    const ops = db.createObjectStore('ops', { keyPath: 'id' });
    ops.createIndex('group', 'group'); ops.createIndex('entityId', 'entityId'); ops.createIndex('stamp', 'stamp');
    db.createObjectStore('queue', { keyPath: 'n', autoIncrement: true });
  } else if (from < 2) {
    // De categoría a tags: también lo que está por enviar y lo que el servidor rechazó. Si algo falla, la base se queda como estaba.
    const ops = (/** @type {Op[]} */ l) => l.map(upgradeOp);
    /** @param {string} name @param {(v: any) => any} fn */
    const each = (name, fn) => { const s = tx.objectStore(name), r = s.getAll(); r.onsuccess = () => { for (const v of r.result) s.put(fn(v)); }; };
    each('recs', upgradeRec); each('server', upgradeRec);
    each('ops', (e) => ({ ...e, op: upgradeOp(e.op), conflicts: upgradeConflicts(e.op.entity, e.conflicts) }));
    each('queue', (q) => ({ ...q, ops: ops(q.ops) }));
    const meta = tx.objectStore('meta'), r = meta.get('rejected'); r.onsuccess = () => { if (r.result) meta.put(r.result.map((/** @type {any} */ x) => ({ ...x, ops: ops(x.ops) })), 'rejected'); };
  }
}

/**
 * @param {{ name: string, idb?: IDBFactory, now?: () => number, channel?: { postMessage: (m: any) => void, onmessage: ((e: any) => void) | null, close: () => void } | null }} o
 */
export async function openEngine({ name, idb = indexedDB, now = () => Date.now(), channel = null }) {
  const db = await openDb(idb, name, DB_VERSION, upgrade);
  /** @type {Map<string, Rec>} */
  const mem = new Map();
  /** @type {Set<(ids: string[]) => void>} */
  const subs = new Set();
  const state = { undo: /** @type {string[]} */ ([]), redo: /** @type {string[]} */ ([]), pending: 0, rejected: 0, notices: 0, device: '', offset: 0 };

  /** @param {Stores} s @param {string} k @param {any} [def] */
  const meta = async (s, k, def = null) => (await req(s.meta.get(k))) ?? def;
  /** @param {Stores} s @param {string} k @param {any} v */
  const setMeta = (s, k, v) => req(s.meta.put(v, k));

  /** @param {Stores} s */
  async function readState(s) {
    state.device = await meta(s, 'device'); state.offset = await meta(s, 'offset', 0); state.undo = await meta(s, 'undo', []); state.redo = await meta(s, 'redo', []);
    let pending = 0; for (const q of /** @type {Queued[]} */ (await req(s.queue.getAll()))) pending += q.ops.length;
    state.pending = pending; state.rejected = (await meta(s, 'rejected', [])).length; state.notices = (await meta(s, 'notices', [])).length;
  }
  /** Relee de la base lo que ha cambiado y avisa. Sin `ids`, todo. @param {string[] | null} ids */
  async function refresh(ids) {
    await db.tx(ALL, 'readonly', async (s) => {
      if (!ids) { mem.clear(); for (const r of await req(s.recs.getAll())) mem.set(r.id, r); }
      else for (const id of ids) { const r = await req(s.recs.get(id)); if (r) mem.set(id, r); else mem.delete(id); }
      await readState(s);
    });
    for (const f of [...subs]) f(ids ?? [...mem.keys()]);
  }
  /** @param {string[]} ids */
  async function changed(ids) { await refresh(ids); channel?.postMessage({ ids }); }
  if (channel) channel.onmessage = (e) => { refresh(e.data.ids).catch(() => {}); };

  await db.tx(ALL, 'readwrite', async (s) => { if (!(await meta(s, 'device'))) await setMeta(s, 'device', randomId()); });
  await refresh(null);

  /**
   * Escribe un grupo dentro de una transacción ya abierta. El reloj se lee y se guarda en ella: dos pestañas no repiten marca.
   * @param {Stores} s @param {(c: { get: (id: string) => Promise<Rec | undefined>, put: (op: Op | null) => Promise<void>, meta: (undoes?: string) => import('../src/ops.js').Meta }) => Promise<void>} build
   */
  async function write(s, build) {
    const clock = createClock({ device: await meta(s, 'device'), now: () => now() + offset, last: await meta(s, 'last') });
    const offset = await meta(s, 'offset', 0), group = randomId();
    /** @type {Op[]} */
    const ops = [];
    /** @type {Map<string, Rec>} */
    const touched = new Map();
    const get = async (/** @type {string} */ id) => touched.get(id) ?? (await req(s.recs.get(id)));
    await build({
      get,
      meta: (undoes) => ({ id: randomId(), group, stamp: clock.next(), undoes: undoes ?? null }),
      async put(op) {
        if (!op) return;
        const bad = validateOp(op);
        if (bad) throw new Error(bad);
        touched.set(op.entityId, applyOp(await get(op.entityId), op));
        ops.push(op);
      },
    });
    if (!ops.length) return null;
    for (const r of touched.values()) s.recs.put(r);
    for (const op of ops) s.ops.put(entry(op, 'pending'));
    s.queue.add({ group, ops });
    // Lo que crea una regla lleva una marca antigua: el reloj no debe retroceder hasta ella.
    await setMeta(s, 'last', ops.reduce((a, op) => (op.stamp > a ? op.stamp : a), (await meta(s, 'last')) ?? ''));
    return { group, ids: [...touched.keys()] };
  }
  /** @param {Stores} s @param {'undo' | 'redo'} stack @param {string} group */
  const pushStack = async (s, stack, group) => setMeta(s, stack, [...(await meta(s, stack, [])), group].slice(-KEEP));

  /**
   * Aplica varios cambios como uno solo: se guardan, se envían y se deshacen a la vez. Devuelve null si no cambian nada.
   * `track: false`: no lo ha hecho la persona, así que «Deshacer» no lo tiene en cuenta (sí se puede desde el histórico).
   * @param {Change[]} changes @param {{ track?: boolean }} [o]
   */
  async function run(changes, { track = true } = {}) {
    /** @type {string[]} */
    const created = [];
    const out = await db.tx(ALL, 'readwrite', async (s) => {
      const w = await write(s, async (c) => {
        for (const x of changes) {
          if (x.do === 'create') {
            const id = x.id ?? randomId();
            if (await c.get(id)) throw new Error('Ese dato ya existe');
            await c.put(createOp(x.entity, id, x.fields, c.meta())); created.push(id);
            continue;
          }
          if (x.do === 'repeat') {
            const rule = view(await c.get(x.rule)), id = repeatId(x.rule, x.date);
            // Si ya existió, aunque se borrara, no se vuelve a crear.
            if (rule && !rule.paused && !(await c.get(id))) await c.put(createOp('movement', id, repeatFields(rule, x.date), { ...c.meta(), stamp: repeatStamp(x.date) }));
            continue;
          }
          const rec = await c.get(x.id);
          // Crea o cambia según lo que haya AHORA: fuera de la transacción, una sincronización podría colarse en medio.
          if (x.do === 'set') {
            if (!rec) await c.put(createOp(x.entity, x.id, x.fields, c.meta()));
            else { if (!isAlive(rec)) await c.put(restoreOp(rec, c.meta())); await c.put(editOp(/** @type {Rec} */ (await c.get(x.id)), x.fields, c.meta())); }
            continue;
          }
          if (!rec) throw new Error('Ese dato ya no existe');
          if (x.do === 'restore') await c.put(isAlive(rec) ? null : restoreOp(rec, c.meta()));
          else if (!isAlive(rec)) throw new Error('Ese dato ya no existe');
          else await c.put(x.do === 'edit' ? editOp(rec, x.changes, c.meta()) : deleteOp(rec, c.meta()));
        }
      });
      if (w && track) { await pushStack(s, 'undo', w.group); await setMeta(s, 'redo', []); }
      return w;
    });
    if (out) await changed(out.ids);
    return out && { group: out.group, created };
  }

  /**
   * Deshace un grupo, propio o de otro dispositivo. Si alguien cambió lo mismo después, no hace nada y devuelve los choques,
   * salvo que se pida con `force`. `ops` hace falta si el grupo no está en este dispositivo.
   * @param {string} group @param {{ force?: boolean, ops?: Op[], stack?: 'undo' | 'redo' | null }} [o]
   * @returns {Promise<{ done: boolean, clash: Clash[], group: string | null }>}
   */
  async function undoGroup(group, { force = false, ops, stack = null } = {}) {
    /** @type {Clash[]} */
    const clash = [];
    const out = await db.tx(ALL, 'readwrite', async (s) => {
      const list = ops ?? /** @type {Entry[]} */ (await req(s.ops.index('group').getAll(group))).filter((e) => e.status !== 'rejected').map((e) => e.op);
      list.sort((a, b) => (a.stamp < b.stamp ? 1 : -1));
      const w = await write(s, async (c) => {
        for (const op of list) {
          const rec = await c.get(op.entityId);
          if (!rec) continue;
          const u = invert(op, rec, c.meta());
          clash.push(...u.clash.map((x) => ({ ...x, id: op.entityId })));
          if (!clash.length || force) await c.put(u.op);
        }
        if (clash.length && !force) throw new Stop();
      });
      // Lo deshecho pasa a la otra pila. Desde el histórico cuenta como un cambio más, que también se puede deshacer.
      if (stack) await setMeta(s, stack, (await meta(s, stack, [])).filter((/** @type {string} */ g) => g !== group));
      if (w) await pushStack(s, stack === 'undo' ? 'redo' : 'undo', w.group);
      if (w && !stack) await setMeta(s, 'redo', []);
      return w;
    }).catch((e) => { if (e instanceof Stop) return null; throw e; });
    await changed(out?.ids ?? []);
    return { done: Boolean(out), clash: force ? [] : clash, group: out?.group ?? null };
  }
  /** @param {'undo' | 'redo'} stack @param {boolean} [force] */
  async function step(stack, force) {
    const group = await db.tx(['meta'], 'readonly', async (s) => (await meta(s, stack, [])).at(-1) ?? null);
    return group ? { ...(await undoGroup(group, { force, stack })), of: group } : { done: false, clash: [], group: null, of: null };
  }

  return {
    run, undoGroup,
    /** Apunta los recurrentes que ya tocan. Repetirlo no duplica nada. El día es el de este equipo, corregido con el del servidor si su reloj va mal. @param {string} [day] */
    async repeat(day = today(new Date(now() + state.offset))) { const due = pendingRepeats(this.all('rule'), day, (id) => mem.has(id)); return due.length ? run(due, { track: false }) : null; },
    /** @param {{ force?: boolean }} [o] */
    undo: (o) => step('undo', o?.force),
    /** @param {{ force?: boolean }} [o] */
    redo: (o) => step('redo', o?.force),
    get canUndo() { return state.undo.length > 0; },
    get canRedo() { return state.redo.length > 0; },
    get pending() { return state.pending; },
    get rejected() { return state.rejected; },
    /** Cambios que coincidieron con los de otro dispositivo y aún no se han visto. */
    get notices() { return state.notices; },
    get device() { return state.device; },
    /** @param {string} id */
    get: (id) => view(mem.get(id)),
    /** Los campos aunque esté borrado: para describirlo en el histórico. @param {string} id @returns {any} */
    peek: (id) => mem.get(id)?.fields ?? null,
    /** @param {string} entity @returns {any[]} */
    all: (entity) => { const out = []; for (const r of mem.values()) if (r.entity === entity) { const v = view(r); if (v) out.push(v); } return out; },
    /** Avisa tras cada cambio, también si lo hizo otra pestaña. Devuelve cómo dejar de escuchar. @param {(ids: string[]) => void} f */
    subscribe: (f) => { subs.add(f); return () => { subs.delete(f); }; },
    /** Operaciones guardadas aquí, de la más reciente a la más antigua. @param {number} [limit] @returns {Promise<Entry[]>} */
    history: (limit = 200) => db.tx(['ops'], 'readonly', async (s) => {
      /** @type {Entry[]} */
      const out = [];
      const r = s.ops.index('stamp').openCursor(null, 'prev');
      for (let c = await req(r); c && out.length < limit; c = await req(r)) { out.push(c.value); c.continue(); }
      return out;
    }),
    /** Histórico de este dispositivo, por grupos. @param {number} [limit] @returns {Promise<import('../src/history.js').Item[]>} */
    groups: (limit = 40) => db.tx(['ops'], 'readonly', async (s) => {
      /** @type {Map<string, Entry[]>} */
      const by = new Map();
      const r = s.ops.index('stamp').openCursor(null, 'prev');
      for (let c = await req(r); c; c = await req(r)) { const e = /** @type {Entry} */ (c.value), l = by.get(e.group); if (l) l.unshift(e); else if (by.size < limit) by.set(e.group, [e]); else break; c.continue(); }
      const out = [];
      for (const g of by.keys()) { const l = /** @type {Entry[]} */ (await req(s.ops.index('group').getAll(g))).sort((a, b) => (order(a) < order(b) ? -1 : 1)); out.push(summarize(l, l[0].op.undoes ? ((await req(s.ops.get(l[0].op.undoes)))?.group ?? null) : null, l[0].status)); }
      return out;
    }),
    /** Cuántas operaciones de un grupo hay aquí: si faltan, para deshacerlo hay que pedirlas al servidor. @param {string} group */
    countOf: (group) => db.tx(['ops'], 'readonly', (s) => req(s.ops.index('group').count(group))),
    async seeNotices() { await db.tx(['meta'], 'readwrite', (s) => setMeta(s, 'notices', [])); await changed([]); },
    /** @returns {Promise<Queued[]>} */
    queue: () => db.tx(['queue'], 'readonly', (s) => req(s.queue.getAll())),
    /** Borra los datos de este dispositivo. */
    async destroy() { channel?.close(); db.close(); await req(idb.deleteDatabase(name)); },
    close() { channel?.close(); db.close(); },
    /** Quita de la lista un grupo que el servidor rechazó. @param {string} group */
    async dismiss(group) {
      await db.tx(['meta'], 'readwrite', async (s) => setMeta(s, 'rejected', (await meta(s, 'rejected', [])).filter((/** @type {any} */ x) => x.group !== group)));
      await changed([]);
    },
    /** @returns {Promise<{ group: string, error: string, ops: Op[] }[]>} */
    problems: () => db.tx(['meta'], 'readonly', (s) => meta(s, 'rejected', [])),
    /** Uso interno de la sincronización. */
    internals: { db, ALL, meta, setMeta, changed, now },
  };
}
class Stop extends Error {}
/** Orden dentro de un grupo. Lo creado por una regla lleva una marca antigua, pero va detrás de la regla. @param {Entry} e */
const order = (e) => (deviceOf(e.stamp) === RULE_DEVICE ? `~${e.stamp}` : e.stamp);

/** @param {Op} op @param {Entry['status']} status @param {Partial<Entry>} [extra] @returns {Entry} */
export const entry = (op, status, extra = {}) => ({ op, id: op.id, group: op.group, entityId: op.entityId, stamp: op.stamp, status, seq: null, conflicts: [], error: null, ...extra });
/** @typedef {Awaited<ReturnType<typeof openEngine>>} Engine */
