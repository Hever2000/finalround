import { useLiveQuery } from 'dexie-react-hooks';
import { listCollections, listFolders, listTracks } from '@/core/db';
import type { Collection } from '@/domain/collection';
import type { Folder } from '@/domain/folder';
import type { Track } from '@/domain/track';

export interface Library {
  tracks: Track[];
  /** En el orden elegido. */
  folders: Folder[];
  collections: Collection[];
}

/** Solo metadatos: el audio nunca se carga para listar. `undefined` mientras lee. */
export function useLibrary(): Library | undefined {
  return useLiveQuery(async () => {
    const [tracks, folders, collections] = await Promise.all([listTracks(), listFolders(), listCollections()]);
    return { tracks, folders, collections };
  }, []);
}
