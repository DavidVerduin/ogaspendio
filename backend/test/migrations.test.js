import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { purgeUsage } from '../src/usage.js';
import { rebuild } from '../src/sync.js';
import { applyOp, createOp } from '../../shared/src/ops.js';
import { stampOf } from '../../shared/src/hlc.js';

const DIR = path.join(import.meta.dirname, '..', 'migrations'), FILES = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
const op = createOp('movement', 'mov-0001', { type: 'expense', amount: 1250, date: '2026-12-26', account: 'cuenta-efectivo' }, { id: 'op-0001', group: 'grupo-0001', stamp: stampOf(1_800_000_000_000, 0, 'aaaaaa') });
/** Datos que podía haber en cada versión. Una migración que cree tablas debe añadir aquí los suyos: el test lo exige. */
const DATA = {
  '001_users.sql': (db) => {
    db.run("INSERT INTO users(id,username,display_name,password_hash,role,created_at) VALUES ('u1','ana','Ana','scrypt$x$y','admin','2026-12-26T00:00:00Z')");
    db.run("INSERT INTO sessions VALUES ('hash','u1',4000000000000)"); db.run("INSERT INTO settings VALUES ('registrationOpen','false')");
  },
  '002_ops.sql': (db) => {
    db.run('INSERT INTO ops(user_id,id,device,entity_id,body,conflicts,created_at) VALUES (?,?,?,?,?,?,?)', 'u1', op.id, 'aaaaaa', op.entityId, JSON.stringify(op), null, 1);
    db.run('INSERT INTO records VALUES (?,?,?,?)', 'u1', op.entityId, op.entity, JSON.stringify(applyOp(null, op))); db.run("INSERT INTO devices VALUES ('u1','aaaaaa','Móvil',1)");
  },
  '003_usage.sql': (db) => {
    db.run("INSERT INTO usage VALUES ('u1','intento-01','2026-12-26','create','expense','inicio','movil',1,'2026.12.26',3000,3,'saved',NULL,'[]',1)");
    db.run("INSERT INTO usage_daily VALUES ('2026-01-01','create','movil','2026.01.01','saved',2,6000,6,1)");
  },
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
  for (const n of names) assert.deepEqual(after[n].map((r, k) => Object.fromEntries(Object.keys(before[n][k] ?? r).map((c) => [c, r[c]]))), before[n], n);
  assert.equal(b.get('SELECT COUNT(*) n FROM schema_migrations').n, FILES.length); assert.deepEqual(b.all('PRAGMA foreign_key_check'), []); assert.equal(b.get('PRAGMA integrity_check').integrity_check, 'ok');
  if (names.includes('ops')) assert.equal(rebuild(b, 'u1').get('mov-0001').fields.amount, 1250); purgeUsage(b); b.close();
  assert.equal(fs.existsSync(copies) ? fs.readdirSync(copies).length : 0, i < FILES.length - 1 ? 1 : 0, 'copia previa solo si había algo que migrar');
});
