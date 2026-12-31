-- Conexión de cada usuario con Ogacount. Solo la llave de su sesión: la contraseña no se guarda nunca.
CREATE TABLE ogacount (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token      TEXT NOT NULL,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL
) WITHOUT ROWID;
