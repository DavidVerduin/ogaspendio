-- Histórico: solo crece. `seq` es el orden de llegada y sirve de cursor para los dispositivos.
CREATE TABLE ops (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id         TEXT NOT NULL,
  device     TEXT NOT NULL,
  entity_id  TEXT NOT NULL,
  body       TEXT NOT NULL,
  conflicts  TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, id)
);
CREATE INDEX ops_user_seq ON ops(user_id, seq);
-- Resultado de aplicar las operaciones: se puede reconstruir entero a partir de `ops`.
CREATE TABLE records (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id      TEXT NOT NULL,
  entity  TEXT NOT NULL,
  body    TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;
CREATE TABLE devices (
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device    TEXT NOT NULL,
  label     TEXT NOT NULL,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (user_id, device)
) WITHOUT ROWID;
