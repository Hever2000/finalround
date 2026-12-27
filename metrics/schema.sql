-- Tabla del contador anónimo de uso: una fila por instalación y día (UTC).
CREATE TABLE IF NOT EXISTS usage (
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  installed INTEGER NOT NULL,
  platform TEXT NOT NULL,
  version TEXT NOT NULL,
  PRIMARY KEY (id, day)
) WITHOUT ROWID;
