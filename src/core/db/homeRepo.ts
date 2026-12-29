import { readLayout, type HomeLayout } from '@/domain/home';
import { countUse } from '../usage';
import { db } from './database';

/** `null`: Inicio está como viene. */
export function loadHomeLayout(): Promise<HomeLayout | null> {
  return db.transaction('r', db.settings, db.collections, async () => {
    const row = await db.settings.get('homeLayout');
    return readLayout(row?.value, await db.collections.toCollection().primaryKeys());
  });
}

/**
 * Lee y guarda en la misma transacción: dos cambios seguidos no se pisan.
 * `initial` es lo que se veía antes del primer cambio; volver a eso es no tener
 * nada guardado.
 */
export async function editHomeLayout(initial: HomeLayout, edit: (layout: HomeLayout) => HomeLayout): Promise<void> {
  await db.transaction('rw', db.settings, db.collections, async () => {
    const value = edit((await loadHomeLayout()) ?? initial);
    // Una playlist que se borró mientras tanto no vuelve a entrar.
    const layout = readLayout(value, await db.collections.toCollection().primaryKeys()) ?? initial;
    const unchanged = layout.length === initial.length && layout.every((item, index) => item === initial[index]);
    if (unchanged) await db.settings.delete('homeLayout');
    else await db.settings.put({ key: 'homeLayout', value: layout });
  });
  countUse('home', { oncePerOpen: true });
}

export async function resetHomeLayout(): Promise<void> {
  await db.settings.delete('homeLayout');
}
