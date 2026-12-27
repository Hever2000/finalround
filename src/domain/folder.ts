import type { Collection, LegacyCollection } from './collection';

/**
 * Carpeta propia, al mismo nivel que Latin y Standard. Esas dos no son filas de
 * esta tabla: ninguna acción sobre carpetas puede alcanzarlas. Una carpeta puede
 * llamarse como un baile («Tango»), así que siempre se la busca por id.
 */
export interface Folder {
  id: string;
  /** Vacío solo en la que crea la conversión, que se muestra traducida hasta que se le cambie el nombre. */
  name: string;
  order: number;
  createdAt: number;
  updatedAt: number;
}

/** Desde qué carpeta suena una canción. Los nombres son los de ese momento. */
export interface FolderOrigin {
  folderId: string;
  folderName: string;
  /** `null`: se sabe la carpeta, pero la canción está en varias de sus playlists. */
  playlist: { id: string; name: string } | null;
}

/** Cuando se sabe de qué playlist sale. */
export type PlaylistOrigin = FolderOrigin & { playlist: NonNullable<FolderOrigin['playlist']> };

/** Una playlist con su carpeta, con los nombres de ahora. `null` si alguna no existe. */
export function originOf(playlistId: string, folders: readonly Folder[], collections: readonly Collection[]): PlaylistOrigin | null {
  const playlist = collections.find(({ id }) => id === playlistId);
  const folder = folders.find(({ id }) => id === playlist?.folderId);
  return playlist && folder ? { folderId: folder.id, folderName: folder.name, playlist: { id: playlist.id, name: playlist.name } } : null;
}

/**
 * La carpeta que comparten todas esas playlists. Si están en más de una, no hay
 * forma de saber cuál se estaba practicando: `undefined`.
 */
export function commonOrigin(playlists: readonly Collection[], folders: readonly Folder[]): FolderOrigin | undefined {
  const [first] = playlists;
  const folder = folders.find(({ id }) => id === first?.folderId);
  if (!first || !folder || playlists.some(({ folderId }) => folderId !== folder.id)) return undefined;
  return { folderId: folder.id, folderName: folder.name, playlist: playlists.length === 1 ? { id: first.id, name: first.name } : null };
}

export const MIGRATED_FOLDER_ID = 'folder:migrated';

interface Ordered {
  order: number;
  createdAt: number;
}

export function sortByOrder<Row extends Ordered>(rows: readonly Row[]): Row[] {
  return rows.toSorted((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

/** Va después de la última, aunque se hayan borrado otras en el medio. */
export function nextOrder(rows: readonly Ordered[]): number {
  return rows.reduce((last, { order }) => Math.max(last, order), -1) + 1;
}

export function playlistsOf(collections: readonly Collection[], folderId: string): Collection[] {
  return sortByOrder(collections.filter((collection) => collection.folderId === folderId));
}

/**
 * Cada «carpeta» de antes pasa a ser una carpeta con una playlist adentro, y las
 * playlists sueltas van juntas a una sola. Las listas conservan su id. Los ids de
 * las carpetas salen de los datos: convertir dos veces la misma copia no duplica.
 */
export function upgradeCollections(legacy: readonly LegacyCollection[]): { folders: Folder[]; collections: Collection[] } {
  // El orden en que se veían hasta ahora.
  const sorted = legacy.toSorted((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
  const folders: Folder[] = [];
  const collections: Collection[] = [];
  const into = (old: LegacyCollection, folderId: string, order: number) => {
    const { kind: _, ...collection } = old;
    collections.push({ ...collection, folderId, order });
  };

  for (const old of sorted.filter(({ kind }) => kind === 'folder')) {
    const { name, createdAt, updatedAt } = old;
    const id = `folder:${old.id}`;
    folders.push({ id, name, order: folders.length, createdAt, updatedAt });
    into(old, id, 0);
  }
  const playlists = sorted.filter(({ kind }) => kind === 'playlist');
  if (playlists.length > 0) {
    folders.push({
      id: MIGRATED_FOLDER_ID,
      name: '',
      order: folders.length,
      createdAt: Math.min(...playlists.map(({ createdAt }) => createdAt)),
      updatedAt: Math.max(...playlists.map(({ updatedAt }) => updatedAt)),
    });
    for (const [order, old] of playlists.entries()) into(old, MIGRATED_FOLDER_ID, order);
  }
  return { folders, collections };
}
