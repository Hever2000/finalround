-- Contador anónimo de uso. Se puede ejecutar entero de nuevo: no borra nada.

-- Una fila por instalación y día. Desde la 0.9.0 el día es el de Argentina; antes era UTC.
CREATE TABLE IF NOT EXISTS usage (
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  installed INTEGER NOT NULL,
  platform TEXT NOT NULL,
  version TEXT NOT NULL,
  PRIMARY KEY (id, day)
) WITHOUT ROWID;

-- Cuánto usó cada instalación ese día: entradas, segundos de música y veces que usó cada función.
-- Los nombres están en functions/_metrics/names.ts. El día va primero: el panel lee por período.
CREATE TABLE IF NOT EXISTS usage_totals (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  id TEXT NOT NULL,
  value INTEGER NOT NULL,
  PRIMARY KEY (day, name, id)
) WITHOUT ROWID;
