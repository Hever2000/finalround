import { liveQuery } from 'dexie';
import { moveInArray } from '@/domain/collection';
import { commonOrigin, nextOrder, sortByOrder, type Folder, type FolderOrigin } from '@/domain/folder';
import type { Track } from '@/domain/track';
import { createId } from '../id';
import { countUse } from '../usage';
import { createCollection, moveCollection, removePlaylists } from './collectionsRepo';
import { db } from './database';

export const listFolders = async (): Promise<Folder[]> => sortByOrder(await db.folders.toArray());

/** Avisa ante cualquier cambio en carpetas o playlists, venga de donde venga. También una vez al empezar. */
export function onPlaylistsChanged(listener: () => void): () => void {
  const subscription = liveQuery(() => Promise.all([db.folders.toArray(), db.collections.toArray()])).subscribe({
    next: () => listener(),
    error: () => undefined,
  });
  return () => subscription.unsubscribe();
}

/**
 * A qué carpeta suma una canción. Manda la playlist desde la que se puso. Sin
 * ella, o si se borró, una canción con baile suma solo a su baile; una sin baile,
 * a la carpeta donde está guardada, si es una sola.
 */
export async function getOrigin({ id, danceId }: Pick<Track, 'id' | 'danceId'>, playlistId?: string): Promise<FolderOrigin | undefined> {
  const started = playlistId === undefined ? undefined : await db.collections.get(playlistId);
  if (!started && danceId) return undefined;
  const playlists = started ? [started] : await db.collections.where('trackIds').equals(id).toArray();
  return commonOrigin(playlists, await db.folders.toArray());
}

export async function createFolder(name: string): Promise<string> {
  const now = Date.now();
  const id = createId();
  await db.transaction('rw', db.folders, async () => {
    const order = nextOrder(await db.folders.toArray());
    await db.folders.add({ id, name: name.trim(), order, createdAt: now, updatedAt: now });
  });
  countUse('folder');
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
