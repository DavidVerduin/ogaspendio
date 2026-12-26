-- Medición de uso. Sin importes, notas ni nombres: la lista cerrada está en shared/src/usage.js.
CREATE TABLE usage (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id          TEXT NOT NULL,
  day         TEXT NOT NULL,
  mode        TEXT NOT NULL,
  type        TEXT NOT NULL,
  origin      TEXT NOT NULL,
  device      TEXT NOT NULL,
  online      INTEGER NOT NULL,
  version     TEXT NOT NULL,
  ms          INTEGER NOT NULL,
  taps        INTEGER NOT NULL,
  result      TEXT NOT NULL,
  after       TEXT,
  steps       TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;
CREATE INDEX usage_day ON usage(day);
-- Totales por día, sin usuario: es lo que queda cuando se borra el detalle.
CREATE TABLE usage_daily (
  day     TEXT NOT NULL,
  mode    TEXT NOT NULL,
  device  TEXT NOT NULL,
  version TEXT NOT NULL,
  result  TEXT NOT NULL,
  n       INTEGER NOT NULL,
  ms      INTEGER NOT NULL,
  taps    INTEGER NOT NULL,
  fixed   INTEGER NOT NULL,
  PRIMARY KEY (day, mode, device, version, result)
) WITHOUT ROWID;
