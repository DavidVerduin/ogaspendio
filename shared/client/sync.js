/** Envía lo pendiente, recibe lo de los demás dispositivos y rehace lo que se ve: lo confirmado más lo que falta por enviar. */
import { createClock, msOf } from '../src/hlc.js';
import { worthTelling } from '../src/history.js';
import { applyOp, OP_VERSION, restamp } from '../src/ops.js';
import { isRepeat } from '../src/repeat.js';
import { req } from './db.js';
import { entry } from './engine.js';

/** @typedef {import('./engine.js').Queued} Queued */
/** @typedef {import('../src/ops.js').Op} Op */
/** @typedef {import('../src/ops.js').Rec} Rec */
/** @typedef {{ now: number, acks: { group: string, error?: string, ops?: { id: string, seq: number, conflicts: any[] }[] }[], snapshot?: Rec[], ops: { seq: number, op: Op, conflicts: any[] }[], cursor: number, more: boolean }} Reply */

/** Operaciones por envío. Un grupo nunca se parte. */
const BATCH = 500;
/** Por debajo de esto, la diferencia con el servidor es retraso de la red. */
const DRIFT_MS = 30_000;

export class SyncError extends Error {
  /** @param {number} status 0 si no hay red @param {string} message */
  constructor(status, message) { super(message); this.status = status; }
}

/**
 * @param {{ engine: import('./engine.js').Engine, label?: string, send: (body: any) => Promise<{ status: number, body: any }>,
 *   lock?: (fn: () => Promise<void>) => Promise<void> }} o `lock` evita que dos pestañas sincronicen a la vez
 */
export function createSync({ engine, send, label = '', lock = (fn) => fn() }) {
  const { db, ALL, meta, setMeta, changed, now } = engine.internals;
  /** @type {Promise<void> | null} */
  let running = null;

  async function round() {
    const { queue, cursor } = await db.tx(ALL, 'readonly', async (s) => ({ queue: /** @type {Queued[]} */ (await req(s.queue.getAll())), cursor: await meta(s, 'cursor') }));
    /** @type {Queued[]} */
    const batch = [];
    for (let n = 0; batch.length < queue.length && (n === 0 || n + queue[batch.length].ops.length <= BATCH);) { const g = queue[batch.length]; batch.push(g); n += g.ops.length; }
    const r = await send({ v: OP_VERSION, device: engine.device, label, cursor, groups: batch.map(({ group, ops }) => ({ group, ops })) });
    if (r.status === 409 && r.body?.code === 'clock') { await fixClock(r.body.now); return true; }
    if (r.status !== 200) throw new SyncError(r.status, r.body?.error ?? 'El servidor no ha podido sincronizar');
    await merge(r.body, batch);
    return r.body.more || queue.length > batch.length;
  }

  /** @param {Reply} reply @param {Queued[]} batch */
  async function merge(reply, batch) {
    const ids = await db.tx(ALL, 'readwrite', async (s) => {
      /** @type {Set<string>} */
      const touched = new Set();
      /** @type {string[]} */
      const notices = [];
      const tell = (/** @type {Op} */ op, /** @type {any[]} */ l) => { if (l.some((c) => worthTelling(op, c))) notices.push(op.id); };
      const confirm = async (/** @type {Op} */ op) => { s.server.put(applyOp(await req(s.server.get(op.entityId)), op)); touched.add(op.entityId); };
      const sent = new Map(batch.map((g) => [g.group, g]));
      for (const a of reply.acks) {
        const g = /** @type {Queued} */ (sent.get(a.group));
        const acks = new Map((a.ops ?? []).map((x) => [x.id, x]));
        for (const op of g.ops) {
          touched.add(op.entityId);
          if (a.error) { s.ops.put(entry(op, 'rejected', { error: a.error })); continue; }
          const k = acks.get(op.id);
          s.ops.put(entry(op, 'synced', { seq: k?.seq ?? null, conflicts: k?.conflicts ?? [] })); tell(op, k?.conflicts ?? []);
          await confirm(op);
        }
        s.queue.delete(/** @type {number} */ (g.n));
        if (a.error) {
          await setMeta(s, 'rejected', [...(await meta(s, 'rejected', [])), { group: g.group, error: a.error, ops: g.ops }]);
          for (const k of ['undo', 'redo']) await setMeta(s, k, (await meta(s, k, [])).filter((/** @type {string} */ x) => x !== g.group));
        }
      }
      let last = await meta(s, 'last'), seen = await meta(s, 'seen');
      const observe = (/** @type {string} */ st) => { if (!last || st > last) last = st; if (!seen || st > seen) seen = st; };
      if (reply.snapshot) {
        for (const id of await req(s.recs.getAllKeys())) touched.add(String(id));
        await req(s.server.clear());
        for (const rec of reply.snapshot) { s.server.put(rec); touched.add(rec.id); for (const st of Object.values(rec.edits)) observe(st); if (rec.del) observe(rec.del.stamp); }
      }
      for (const { seq, op, conflicts } of reply.ops) { s.ops.put(entry(op, 'synced', { seq, conflicts })); tell(op, conflicts); observe(op.stamp); await confirm(op); }
      const drift = reply.now - now();
      await setMeta(s, 'offset', Math.abs(drift) > DRIFT_MS ? drift : 0);
      await setMeta(s, 'last', last); await setMeta(s, 'seen', seen); await setMeta(s, 'cursor', reply.cursor);
      if (notices.length) await setMeta(s, 'notices', [...new Set([...(await meta(s, 'notices', [])), ...notices])].slice(-200));
      await rebuild(s, touched);
      return [...touched];
    });
    await changed(ids);
  }

  /** @param {import('./db.js').Stores} s @param {Iterable<string>} ids */
  async function rebuild(s, ids) {
    const pending = /** @type {Queued[]} */ (await req(s.queue.getAll())).flatMap((q) => q.ops);
    /** @type {Map<string, Op[]>} */
    const by = new Map();
    for (const op of pending) by.set(op.entityId, [...(by.get(op.entityId) ?? []), op]);
    for (const id of ids) {
      /** @type {Rec | undefined} */
      let rec = await req(s.server.get(id));
      for (const op of by.get(id) ?? []) rec = applyOp(rec, op);
      if (rec) s.recs.put(rec); else s.recs.delete(id);
    }
  }

  /** El reloj de este equipo iba adelantado: se rehacen las marcas de lo que aún no se ha enviado. @param {number} server */
  async function fixClock(server) {
    const ids = await db.tx(ALL, 'readwrite', async (s) => {
      const offset = server - now(), clock = createClock({ device: engine.device, now: () => now() + offset, last: await meta(s, 'seen') });
      const all = /** @type {Queued[]} */ (await req(s.queue.getAll()));
      // Recurrentes de días que aún no han llegado: se quitan, y se apuntarán cuando toque de verdad. Su marca es fija, así que reenviarlos no acabaría nunca.
      const early = new Set(all.flatMap((q) => q.ops).filter((op) => isRepeat(op) && msOf(op.stamp) > server).map((op) => op.entityId));
      for (const op of all.flatMap((q) => q.ops)) if (early.has(op.entityId)) s.ops.delete(op.id);
      const queue = all.map((q) => ({ ...q, ops: q.ops.filter((op) => !early.has(op.entityId)) })), flat = restamp(queue.flatMap((q) => q.ops), clock.next);
      let i = 0;
      for (const q of queue) { const ops = flat.slice(i, (i += q.ops.length)); if (ops.length) s.queue.put({ ...q, ops }); else s.queue.delete(/** @type {number} */ (q.n)); for (const op of ops) s.ops.put(entry(op, 'pending')); }
      await setMeta(s, 'offset', offset); await setMeta(s, 'last', clock.next());
      const touched = new Set([...early, ...flat.map((op) => op.entityId)]);
      await rebuild(s, touched);
      return [...touched];
    });
    await changed(ids);
  }

  return {
    /** Sincroniza hasta quedar al día. Si ya está en ello, espera a que termine. Lanza SyncError si no puede. */
    sync() {
      return (running ??= lock(async () => { while (await round()); }).finally(() => { running = null; }));
    },
  };
}
