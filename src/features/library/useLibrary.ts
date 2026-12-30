import { useLiveQuery } from 'dexie-react-hooks';
import { db, listCollections, listFolders, listTracks } from '@/core/db';
import type { Collection } from '@/domain/collection';
import type { Folder } from '@/domain/folder';
import { orderCollections } from '@/domain/library';
import type { Track } from '@/domain/track';
import { remember } from './remembered';

export interface Library {
  tracks: Track[];
  /** En el orden elegido. */
  folders: Folder[];
  /** Con las canciones en el orden en que se ven, que puede no ser el guardado. */
  collections: Collection[];
}

async function readLibrary(): Promise<Library> {
  const [tracks, folders, collections] = await Promise.all([listTracks(), listFolders(), listCollections()]);
  return { tracks, folders, collections: orderCollections(tracks, collections) };
}

const recall = remember([db.tracks, db.folders, db.collections], readLibrary);

/** Solo metadatos: el audio nunca se carga para listar. `undefined` mientras lee. */
export function useLibrary(): Library | undefined {
  return useLiveQuery(readLibrary, [], recall());
}
