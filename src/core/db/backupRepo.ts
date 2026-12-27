import type { EntityTable, IDType } from 'dexie';
import { fillMissing, replaceIds, type LibraryData } from '@/domain/backup';
import { nextOrder } from '@/domain/folder';
import { readLayout } from '@/domain/home';
import type { Profile } from '@/domain/profile';
import { db, type PlaylistCoverRow } from './database';

/**
 * Todo lo que no se puede reconstruir. Quedan afuera las tapas, que se vuelven a
 * sacar de cada archivo, y lo pasajero: la cola, los borradores y los tramos.
 */
export function readLibrary(): Promise<LibraryData & { profile: Profile | null; covers: PlaylistCoverRow[] }> {
  return db.transaction('r', [db.tracks, db.folders, db.collections, db.playlistCovers, db.simulations, db.routines, db.workouts, db.settings], async () => {
    const [tracks, folders, collections, covers, simulations, routines, workouts, app, home, profile] = await Promise.all([
      db.tracks.toArray(), db.folders.toArray(), db.collections.toArray(), db.playlistCovers.toArray(), db.simulations.toArray(), db.routines.toArray(), db.workouts.toArray(),
      db.settings.get('app'), db.settings.get('homeLayout'), db.settings.get('profile'),
    ]);
    return {
      tracks, folders, collections, covers, simulations, routines, workouts,
      settings: app?.key === 'app' ? app.value : null,
      homeLayout: readLayout(home?.value, collections.map(({ id }) => id)),
      profile: profile?.key === 'profile' ? profile.value : null,
    };
  });
}

async function addMissing<Row extends { id: string }>(table: EntityTable<Row, 'id'>, rows: readonly Row[]): Promise<void> {
  const current = await table.bulkGet(rows.map(({ id }) => id as IDType<Row, 'id'>));
  await table.bulkAdd(rows.filter((_, index) => current[index] === undefined));
}

/** Las carpetas que falten y sus playlists. Va dentro de la transacción de `mergeLibrary`. */
async function mergePlaylists(saved: Pick<LibraryData, 'folders' | 'collections'>): Promise<void> {
  const present = new Set(await db.tracks.toCollection().primaryKeys());
  const current = new Map((await db.collections.toArray()).map((collection) => [collection.id, collection]));

  // Si sus playlists ya están en otra carpeta, la de la copia volvería vacía.
  const emptied = (id: string) => {
    const own = saved.collections.filter(({ folderId }) => folderId === id);
    return own.length > 0 && own.every((collection) => current.has(collection.id));
  };
  // Lo que se suma va después de lo que ya está.
  const firstFolder = nextOrder(await db.folders.toArray());
  await addMissing(db.folders, saved.folders.filter(({ id }) => !emptied(id)).map((folder) => ({ ...folder, order: firstFolder + folder.order })));

  for (const collection of saved.collections) {
    const own = current.get(collection.id);
    const trackIds = [...new Set([...(own?.trackIds ?? []), ...collection.trackIds])].filter((id) => present.has(id));
    const first = nextOrder([...current.values()].filter(({ folderId }) => folderId === collection.folderId));
    await db.collections.put({ ...(own ?? { ...collection, order: first + collection.order }), trackIds });
  }
}

/**
 * Suma lo de una copia, todo o nada: lo que ya está en el dispositivo no se borra
 * ni se pisa. Los audios se agregan antes, con `addTrack`. `ids`: con qué id quedó
 * cada canción de la copia.
 */
export async function mergeLibrary(
  saved: LibraryData,
  { profile, covers }: { profile: Profile | null; covers: readonly PlaylistCoverRow[] },
  ids: ReadonlyMap<string, string>,
): Promise<void> {
  const { collections, simulations, routines, workouts } = replaceIds(
    { collections: saved.collections, simulations: saved.simulations, routines: saved.routines, workouts: saved.workouts },
    ids,
  );
  await db.transaction('rw', [db.tracks, db.folders, db.collections, db.playlistCovers, db.simulations, db.routines, db.workouts, db.settings], async () => {
    for (const track of saved.tracks) {
      const current = await db.tracks.get(ids.get(track.id) ?? track.id);
      if (current) await db.tracks.update(current.id, fillMissing(current, track));
    }
    await mergePlaylists({ folders: saved.folders, collections });
    for (const cover of covers) {
      const wanted = (await db.collections.get(cover.playlistId)) && !(await db.playlistCovers.get(cover.playlistId));
      if (wanted) await db.playlistCovers.add(cover);
    }
    await addMissing(db.simulations, simulations);
    await addMissing(db.routines, routines);
    await addMissing(db.workouts, workouts);
    if (saved.settings && !(await db.settings.get('app'))) await db.settings.add({ key: 'app', value: saved.settings });
    if (saved.homeLayout && !(await db.settings.get('homeLayout'))) await db.settings.add({ key: 'homeLayout', value: saved.homeLayout });
    if (profile && !(await db.settings.get('profile'))) await db.settings.add({ key: 'profile', value: profile });
  });
}
