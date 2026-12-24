import { useLiveQuery } from 'dexie-react-hooks';
import { listCollections, listTracks } from '@/core/db';
import type { Collection } from '@/domain/collection';
import type { Track } from '@/domain/track';

export interface Library {
  tracks: Track[];
  collections: Collection[];
}

/** Solo metadatos: el audio nunca se carga para listar. `undefined` mientras lee. */
export function useLibrary(): Library | undefined {
  return useLiveQuery(async () => {
    const [tracks, collections] = await Promise.all([listTracks(), listCollections()]);
    collections.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
    return { tracks, collections };
  }, []);
}
