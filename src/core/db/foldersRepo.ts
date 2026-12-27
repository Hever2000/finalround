import { moveInArray } from '@/domain/collection';
import { nextOrder, sortByOrder, type Folder } from '@/domain/folder';
import { createId } from '../id';
import { createCollection, moveCollection, removePlaylists } from './collectionsRepo';
import { db } from './database';

export const listFolders = async (): Promise<Folder[]> => sortByOrder(await db.folders.toArray());

export async function createFolder(name: string): Promise<string> {
  const now = Date.now();
  const id = createId();
  await db.transaction('rw', db.folders, async () => {
    const order = nextOrder(await db.folders.toArray());
    await db.folders.add({ id, name: name.trim(), order, createdAt: now, updatedAt: now });
  });
  return id;
}

export async function renameFolder(id: string, name: string): Promise<void> {
  await db.folders.update(id, { name: name.trim(), updatedAt: Date.now() });
}

export async function reorderFolders(from: number, to: number): Promise<void> {
  await db.transaction('rw', db.folders, async () => {
    const folders = moveInArray(await listFolders(), from, to);
    await db.folders.bulkUpdate(folders.map(({ id }, order) => ({ key: id, changes: { order } })));
  });
}

/** Todo o nada: si falla la playlist, no queda una carpeta vacía. */
export const createCollectionInNewFolder = (folderName: string, name: string, trackIds: readonly string[]): Promise<string> =>
  db.transaction('rw', db.folders, db.collections, async () => createCollection(await createFolder(folderName), name, trackIds));

export const moveCollectionToNewFolder = (id: string, folderName: string): Promise<void> =>
  db.transaction('rw', db.folders, db.collections, async () => moveCollection(id, await createFolder(folderName)));

/** Con sus playlists, todo o nada. Los temas siguen en la biblioteca. */
export async function deleteFolder(id: string): Promise<void> {
  await db.transaction('rw', db.folders, db.collections, db.playlistCovers, db.settings, async () => {
    await removePlaylists(await db.collections.where('folderId').equals(id).primaryKeys());
    await db.folders.delete(id);
  });
}
