import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { upgradeConflicts, upgradeOp, upgradeRec } from '../../shared/src/upgrade.js';

const MIGRATIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

/**
 * Abre la base y aplica las migraciones pendientes, cada una en su transacción.
 * Si ya había datos, antes guarda una copia: Watchtower actualiza de madrugada, sin nadie delante.
 */
export function openDb(file, { backups = 5, migrations = MIGRATIONS } = {}) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (file !== ':memory:') raw.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');

  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = raw.prepare(sql)));
    return s;
  };
  let depth = 0;
  const db = {
    raw,
    get: (sql, ...a) => stmt(sql).get(...a),
    all: (sql, ...a) => stmt(sql).all(...a),
    run: (sql, ...a) => stmt(sql).run(...a),
    /** Las funciones deben ser síncronas: node:sqlite comparte una única conexión. */
    tx(fn) {
      if (depth) return fn();
      raw.exec('BEGIN IMMEDIATE');
      depth++;
      try { const r = fn(); raw.exec('COMMIT'); return r; }
      catch (e) { raw.exec('ROLLBACK'); throw e; }
      finally { depth--; }
    },
    close: () => raw.close(),
  };

  // Las migraciones que cambian lo guardado en JSON usan el mismo código que el dispositivo.
  const json = (name, fn) => raw.function(name, { deterministic: true, varargs: true }, (...a) => JSON.stringify(fn(...a.map((x) => JSON.parse(x)))));
  json('subir_op', upgradeOp); json('subir_registro', upgradeRec); json('subir_choques', (op, l) => upgradeConflicts(op.entity, l));

  raw.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set(db.all('SELECT version FROM schema_migrations').map((r) => r.version));
  const pending = fs.readdirSync(migrations).filter((x) => /^\d{3}_.+\.sql$/.test(x) && !done.has(x)).sort();
  if (pending.length && done.size && file !== ':memory:') backup(raw, file, pending[0], backups);
  for (const f of pending) {
    db.tx(() => {
      raw.exec(fs.readFileSync(path.join(migrations, f), 'utf8'));
      db.run('INSERT INTO schema_migrations VALUES (?,?)', f, new Date().toISOString());
    });
  }
  return db;
}

/** Copia coherente aunque haya WAL. Conserva las `keep` más recientes. */
function backup(raw, file, next, keep) {
  const dir = path.join(path.dirname(file), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-antes-de-${next.slice(0, 3)}.db`;
  raw.exec(`VACUUM INTO '${path.join(dir, name).replaceAll("'", "''")}'`);
  for (const old of fs.readdirSync(dir).filter((x) => x.endsWith('.db')).sort().reverse().slice(keep)) fs.rmSync(path.join(dir, old));
}
