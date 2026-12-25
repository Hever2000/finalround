import type { EntityTable, IDType } from 'dexie';
import { fillMissing, replaceIds, type LibraryData } from '@/domain/backup';
import type { Profile } from '@/domain/profile';
import { db } from './database';

/**
 * Todo lo que no se puede reconstruir. Quedan afuera las tapas, que se vuelven a
 * sacar de cada archivo, y lo pasajero: la cola, los borradores y los tramos.
 */
export function readLibrary(): Promise<LibraryData & { profile: Profile | null }> {
  return db.transaction('r', [db.tracks, db.collections, db.simulations, db.routines, db.workouts, db.settings], async () => {
    const [tracks, collections, simulations, routines, workouts, app, profile] = await Promise.all([
      db.tracks.toArray(), db.collections.toArray(), db.simulations.toArray(), db.routines.toArray(), db.workouts.toArray(),
      db.settings.get('app'), db.settings.get('profile'),
    ]);
    return {
      tracks, collections, simulations, routines, workouts,
      settings: app?.key === 'app' ? app.value : null,
      profile: profile?.key === 'profile' ? profile.value : null,
    };
  });
}

async function addMissing<Row extends { id: string }>(table: EntityTable<Row, 'id'>, rows: readonly Row[]): Promise<void> {
  const current = await table.bulkGet(rows.map(({ id }) => id as IDType<Row, 'id'>));
  await table.bulkAdd(rows.filter((_, index) => current[index] === undefined));
}

/**
 * Suma lo de una copia, todo o nada: lo que ya está en el dispositivo no se borra
 * ni se pisa. Los audios se agregan antes, con `addTrack`. `ids`: con qué id quedó
 * cada canción de la copia.
 */
export async function mergeLibrary(saved: LibraryData, profile: Profile | null, ids: ReadonlyMap<string, string>): Promise<void> {
  const { collections, simulations, routines, workouts } = replaceIds(
    { collections: saved.collections, simulations: saved.simulations, routines: saved.routines, workouts: saved.workouts },
    ids,
  );
  await db.transaction('rw', [db.tracks, db.collections, db.simulations, db.routines, db.workouts, db.settings], async () => {
    for (const track of saved.tracks) {
      const current = await db.tracks.get(ids.get(track.id) ?? track.id);
      if (current) await db.tracks.update(current.id, fillMissing(current, track));
    }
    const present = new Set(await db.tracks.toCollection().primaryKeys());
    for (const collection of collections) {
      const current = await db.collections.get(collection.id);
      const trackIds = [...new Set([...(current?.trackIds ?? []), ...collection.trackIds])].filter((id) => present.has(id));
      await db.collections.put({ ...(current ?? collection), trackIds });
    }
    await addMissing(db.simulations, simulations);
    await addMissing(db.routines, routines);
    await addMissing(db.workouts, workouts);
    if (saved.settings && !(await db.settings.get('app'))) await db.settings.add({ key: 'app', value: saved.settings });
    if (profile && !(await db.settings.get('profile'))) await db.settings.add({ key: 'profile', value: profile });
  });
}
