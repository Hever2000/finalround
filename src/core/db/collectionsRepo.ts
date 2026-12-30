import { moveInArray, type Collection, type CollectionSort } from '@/domain/collection';
import { nextOrder, playlistsOf } from '@/domain/folder';
import { withoutPlaylists } from '@/domain/home';
import { orderCollections } from '@/domain/library';
import { createId } from '../id';
import { countUse } from '../usage';
import { db } from './database';

export const listCollections = (): Promise<Collection[]> => db.collections.toArray();

/** Dentro de una transacción: el lugar al final de una carpeta. Falla si se borró, porque no hay playlists sueltas. */
async function placeIn(folderId: string): Promise<Pick<Collection, 'folderId' | 'order'>> {
  if (!(await db.folders.get(folderId))) throw new Error('no folder');
  return { folderId, order: nextOrder(await db.collections.where('folderId').equals(folderId).toArray()) };
}

export async function createCollection(folderId: string, name: string, trackIds: readonly string[] = []): Promise<string> {
  const now = Date.now();
  const id = createId();
  await db.transaction('rw', db.folders, db.collections, async () => {
    await db.collections.add({
      id,
      ...(await placeIn(folderId)),
      name: name.trim(),
      trackIds: [...new Set(trackIds)],
      createdAt: now,
      updatedAt: now,
    });
  });
  countUse('playlist');
  return id;
}

/** `image`: `null` vuelve a la portada gris; sin ella, queda la que está. */
export async function editCollection(id: string, { name, image }: { name: string; image?: Blob | null }): Promise<void> {
  const updatedAt = Date.now();
  await db.transaction('rw', db.collections, db.playlistCovers, async () => {
    // Pudo eliminarse mientras se editaba: su portada quedaría huérfana.
    if (!(await db.collections.get(id))) return;
    await db.collections.update(id, { name: name.trim(), updatedAt });
    if (image) await db.playlistCovers.put({ playlistId: id, image, updatedAt });
    else if (image === null) await db.playlistCovers.delete(id);
  });
}

export async function moveCollection(id: string, folderId: string): Promise<void> {
  await db.transaction('rw', db.folders, db.collections, async () => {
    await db.collections.update(id, { ...(await placeIn(folderId)), updatedAt: Date.now() });
  });
}

/** El orden de las playlists dentro de su carpeta. */
export async function reorderCollections(folderId: string, from: number, to: number): Promise<void> {
  await db.transaction('rw', db.collections, async () => {
    const collections = moveInArray(playlistsOf(await listCollections(), folderId), from, to);
    await db.collections.bulkUpdate(collections.map(({ id }, order) => ({ key: id, changes: { order } })));
  });
}

/** Dentro de una transacción con estas tres tablas. */
export async function removePlaylists(ids: readonly string[]): Promise<void> {
  await db.collections.bulkDelete([...ids]);
  await db.playlistCovers.bulkDelete([...ids]);
  await db.settings.where('key').equals('homeLayout').modify((row) => {
    if (row.key === 'homeLayout') row.value = withoutPlaylists(row.value, ids);
  });
}

/** Borra solo la agrupación: los temas siguen en la biblioteca. */
export async function deleteCollection(id: string): Promise<void> {
  await db.transaction('rw', db.collections, db.playlistCovers, db.settings, () => removePlaylists([id]));
}

async function editTrackIds(id: string, edit: (trackIds: string[]) => string[]): Promise<void> {
  await db.collections
    .where('id')
    .equals(id)
    .modify((collection) => {
      collection.trackIds = edit(collection.trackIds);
      collection.updatedAt = Date.now();
    });
}

export const addToCollection = (id: string, trackIds: readonly string[]): Promise<void> =>
  editTrackIds(id, (current) => [...new Set([...current, ...trackIds])]);

export const removeFromCollection = (id: string, trackId: string): Promise<void> =>
  editTrackIds(id, (current) => current.filter((candidate) => candidate !== trackId));

/** Mueve una canción desde el orden que se ve, que pasa a ser el propio de la playlist. */
export async function reorderCollection(id: string, from: number, to: number): Promise<void> {
  await db.transaction('rw', db.tracks, db.collections, async () => {
    const stored = await db.collections.get(id);
    if (!stored) return;
    const tracks = await db.tracks.where('id').anyOf(stored.trackIds).toArray();
    const [shown] = orderCollections(tracks, [stored]);
    await db.collections.update(id, { sort: 'manual', trackIds: moveInArray(shown!.trackIds, from, to), updatedAt: Date.now() });
  });
}

/** No toca `trackIds`: el orden propio sigue guardado mientras se ve por fecha. */
export async function setCollectionSort(id: string, sort: CollectionSort): Promise<void> {
  await db.collections
    .where('id')
    .equals(id)
    .modify((collection) => {
      if (sort === 'manual') collection.sort = sort;
      else delete collection.sort;
      collection.updatedAt = Date.now();
    });
}
