import { moveInArray, type Collection, type CollectionKind } from '@/domain/collection';
import { createId } from '../id';
import { db } from './database';

export const listCollections = (): Promise<Collection[]> => db.collections.toArray();

export async function createCollection(
  kind: CollectionKind,
  name: string,
  trackIds: readonly string[] = [],
): Promise<string> {
  const now = Date.now();
  const id = createId();
  await db.collections.add({
    id,
    kind,
    name: name.trim(),
    trackIds: [...new Set(trackIds)],
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export async function renameCollection(id: string, name: string): Promise<void> {
  await db.collections.update(id, { name: name.trim(), updatedAt: Date.now() });
}

/** Borra solo la agrupación: los temas siguen en la biblioteca. */
export const deleteCollection = (id: string): Promise<void> => db.collections.delete(id);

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

export const reorderCollection = (id: string, from: number, to: number): Promise<void> =>
  editTrackIds(id, (current) => moveInArray(current, from, to));
