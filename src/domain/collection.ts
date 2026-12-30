/** Playlist propia: siempre dentro de una carpeta. Los diez bailes no son colecciones, salen de `danceId`. */
export interface Collection {
  id: string;
  folderId: string;
  name: string;
  /** Referencias en el orden propio. Un tema aparece una sola vez por colección. */
  trackIds: string[];
  /** Se ve en el orden de `trackIds`. Sin esto, por fecha de importación (`orderCollections`). */
  sort?: 'manual';
  /** Posición dentro de su carpeta. */
  order: number;
  createdAt: number;
  updatedAt: number;
}

export type CollectionSort = 'date' | 'manual';

/** Hasta la 0.6.0, «carpeta» y «playlist» eran la misma lista suelta de canciones. */
export type LegacyCollection = Omit<Collection, 'folderId' | 'order' | 'sort'> & { kind: 'folder' | 'playlist' };

export function moveInArray<T>(list: readonly T[], from: number, to: number): T[] {
  const copy = [...list];
  if (from < 0 || from >= copy.length) return copy;
  const [item] = copy.splice(from, 1);
  copy.splice(Math.max(0, Math.min(to, copy.length)), 0, item!);
  return copy;
}
