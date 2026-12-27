import { Link } from 'react-router';
import type { Collection } from '@/domain/collection';
import type { Track } from '@/domain/track';
import { tracksOfCollection } from '@/domain/library';
import { PlaylistArtwork } from '@/features/artwork';

interface PlaylistRowProps {
  playlist: Collection;
  tracks: readonly Track[];
  /** Pantalla a la que lleva «Volver». Si no se dice, su carpeta: así sirve aunque se la mueva a otra. */
  backTo?: string;
}

/** Igual que la fila de un baile, con su portada. */
export function PlaylistRow({ playlist, tracks, backTo }: PlaylistRowProps) {
  return (
    <Link
      to={`/library/collection/${playlist.id}`}
      state={backTo && { backTo }}
      viewTransition
      className="flex min-h-14 min-w-0 flex-1 items-center gap-4 rounded-md px-2 hover:bg-surface"
    >
      <PlaylistArtwork playlistId={playlist.id} className="size-11" />
      <span className="min-w-0 flex-1 truncate font-medium">{playlist.name}</span>{' '}
      <span className="tabular text-sm text-muted">{tracksOfCollection(tracks, playlist).length}</span>
    </Link>
  );
}
