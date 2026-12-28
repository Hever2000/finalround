import Dexie, { type Table } from 'dexie';

/** Una importación escribe canción por canción: se vuelve a leer cuando para. */
const SETTLE_MS = 300;

/**
 * Lo último leído de la base, para que una pantalla se dibuje completa de entrada:
 * al volver atrás, el router recupera el desplazamiento una sola vez y necesita
 * las filas ya puestas. Nunca devuelve algo viejo: cualquier escritura en `tables`
 * lo descarta antes de que siga quien la pidió, y hasta releer no hay nada.
 */
export function remember<T>(tables: readonly Table[], read: () => Promise<T>): () => T | undefined {
  const parts = tables.map((table) => `idb://${table.db.name}/${table.name}/`);
  let value: T | undefined;
  let changes = 0;
  let started = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const refresh = async () => {
    const before = changes;
    const result = await read().catch(() => undefined);
    // Si algo cambió mientras se leía, ya hay otra lectura en camino.
    if (before === changes) value = result;
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void refresh(), SETTLE_MS);
  };

  return () => {
    if (!started) {
      started = true;
      Dexie.on('storagemutated', (changed) => {
        if (!Object.keys(changed).some((key) => parts.some((part) => key.startsWith(part)))) return;
        changes += 1;
        value = undefined;
        schedule();
      });
      schedule();
    }
    return value;
  };
}
