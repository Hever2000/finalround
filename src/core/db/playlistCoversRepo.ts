import { db, type PlaylistCoverRow } from './database';

export type { PlaylistCoverRow } from './database';

export const listPlaylistCovers = (): Promise<PlaylistCoverRow[]> => db.playlistCovers.toArray();
