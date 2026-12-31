import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { purgeUsage } from '../src/usage.js';
import { rebuild } from '../src/sync.js';
import { applyOp } from '../../shared/src/ops.js';
import { stampOf } from '../../shared/src/hlc.js';
import { upgradeConflicts, upgradeOp, upgradeRec } from '../../shared/src/upgrade.js';

const DIR = path.join(import.meta.dirname, '..', 'migrations'), FILES = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
/** Operaciones tal como se guardaban antes de los tags: versión 1 y una sola categoría. */
const v1 = (n, kind, entity, entityId, x) => ({ id: `op-000${n}`, v: 1, group: 'grupo-0001', stamp: stampOf(1_800_000_000_000 + n, 0, 'aaaaaa'), undoes: null, kind, entity, entityId, before: {}, after: {}, base: {}, ...x });
const LOOK = { kind: 'expense', icon: 'house', color: '#4a7fd6' }, MOVE = { type: 'expense', amount: 1250, date: '2026-12-26', account: 'cuenta-efectivo' };
const OPS = [
  v1(1, 'create', 'category', 'cat-casa', { after: { name: 'Casa', ...LOOK } }), v1(2, 'create', 'category', 'cat-ocio', { after: { name: 'Ocio', ...LOOK } }), v1(3, 'create', 'movement', 'mov-0001', { after: { ...MOVE, category: 'cat-casa' } }),
  v1(4, 'edit', 'movement', 'mov-0001', { before: { category: 'cat-casa' }, after: { category: 'cat-ocio' }, base: { category: stampOf(1_800_000_000_003, 0, 'aaaaaa') } }), v1(5, 'create', 'movement', 'mov-0002', { after: { ...MOVE, type: 'transfer', category: null, toAccount: 'cuenta-dos' } }), v1(6, 'create', 'budget', 'pre-cat-casa', { after: { category: 'cat-casa', amount: 5 } }),
];
const CLASH = [{ field: 'category', winner: 'op', op: 'cat-ocio', current: 'cat-casa' }];
/** Datos que podía haber en cada versión. Una migración que cree tablas debe añadir aquí los suyos: el test lo exige. */
const DATA = {
  '001_users.sql': (db) => {
    db.run("INSERT INTO users(id,username,display_name,password_hash,role,created_at) VALUES ('u1','ana','Ana','scrypt$x$y','admin','2026-12-26T00:00:00Z')");
    db.run("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES ('hash','u1',4000000000000)"); db.run("INSERT INTO settings VALUES ('registrationOpen','false')");
  },
  '002_ops.sql': (db) => {
    const recs = new Map();
    for (const op of OPS) { db.run('INSERT INTO ops(user_id,id,device,entity_id,body,conflicts,created_at) VALUES (?,?,?,?,?,?,?)', 'u1', op.id, 'aaaaaa', op.entityId, JSON.stringify(op), op.kind === 'edit' ? JSON.stringify(CLASH) : null, 1); recs.set(op.entityId, applyOp(recs.get(op.entityId), op)); }
    for (const r of recs.values()) db.run('INSERT INTO records VALUES (?,?,?,?)', 'u1', r.id, r.entity, JSON.stringify(r)); db.run("INSERT INTO devices VALUES ('u1','aaaaaa','Móvil',1)");
  },
  '003_usage.sql': (db) => {
    db.run("INSERT INTO usage VALUES ('u1','intento-01','2026-12-26','create','expense','inicio','movil',1,'2026.12.26',3000,3,'saved',NULL,'[]',1)");
    db.run("INSERT INTO usage_daily VALUES ('2026-01-01','create','movil','2026.01.01','saved',2,6000,6,1)");
  },
  '006_ogacount.sql': (db) => db.run("INSERT INTO ogacount VALUES ('u1','llave','Ana','2026-12-31T00:00:00Z')"),
  // Lo de arriba se escribe como antes de los tags: a partir de esta versión ya estaría convertido.
  '005_tags.sql': (db) => db.raw.exec(fs.readFileSync(path.join(DIR, '005_tags.sql'), 'utf8')),
};
const tables = (db) => db.raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'schema_migrations' ORDER BY name").all().map((x) => x.name);
const dump = (db, names) => Object.fromEntries(names.map((n) => [n, db.raw.prepare(`SELECT * FROM ${n}`).all().map((r) => ({ ...r }))]));

for (const [i, last] of FILES.entries()) test(`una base con datos de la versión ${last.slice(0, 3)} se actualiza sin perder nada`, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ver-')); t.after(() => fs.rmSync(dir, { recursive: true })); const old = path.join(dir, 'm'), file = path.join(dir, 'd', 'x.db'), copies = path.join(dir, 'd', 'backups'); fs.mkdirSync(old);
  for (const f of FILES.slice(0, i + 1)) fs.copyFileSync(path.join(DIR, f), path.join(old, f));
  const a = openDb(file, { migrations: old }); for (const f of FILES.slice(0, i + 1)) DATA[f]?.(a);
  const names = tables(a), before = dump(a, names); for (const n of names) assert.ok(before[n].length, `faltan datos de ejemplo para «${n}»`); a.close();

  const b = openDb(file), after = dump(b, names);
  // Una columna nueva es correcta; perder o cambiar lo que había, no.
  // Y el paso de categorías a tags cambia el texto de operaciones y registros, siempre igual que en el dispositivo.
  if (names.includes('ops')) { const up = (fn) => (r) => ({ ...r, ...fn(r, JSON.parse(r.body)) }); before.ops = before.ops.map(up((r, op) => ({ body: JSON.stringify(upgradeOp(op)), conflicts: r.conflicts && JSON.stringify(upgradeConflicts(op.entity, JSON.parse(r.conflicts))) }))); before.records = before.records.map(up((r, x) => ({ body: JSON.stringify(upgradeRec(x)), entity: upgradeRec(x).entity }))); }
  for (const n of names) assert.deepEqual(after[n].map((r, k) => Object.fromEntries(Object.keys(before[n][k] ?? r).map((c) => [c, r[c]]))), before[n], n);
  assert.equal(b.get('SELECT COUNT(*) n FROM schema_migrations').n, FILES.length); assert.deepEqual(b.all('PRAGMA foreign_key_check'), []); assert.equal(b.get('PRAGMA integrity_check').integrity_check, 'ok');
  if (names.includes('ops')) {
    const all = rebuild(b, 'u1'); assert.deepEqual(all.get('mov-0001').fields, { ...MOVE, tags: ['cat-ocio'] }); assert.deepEqual(all.get('mov-0002').fields.tags, []); assert.deepEqual(all.get('pre-cat-casa').fields, { tag: 'cat-casa', amount: 5 });
    for (const r of b.all('SELECT entity, body FROM records')) { const x = JSON.parse(r.body); assert.deepEqual(all.get(x.id), x, 'los registros coinciden con el histórico'); assert.equal(r.entity, x.entity); assert.notEqual(r.entity, 'category'); }
  } purgeUsage(b); b.close();
  assert.equal(fs.existsSync(copies) ? fs.readdirSync(copies).length : 0, i < FILES.length - 1 ? 1 : 0, 'copia previa solo si había algo que migrar');
});
