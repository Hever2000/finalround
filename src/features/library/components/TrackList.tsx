import { useState, type ReactNode } from 'react';
import { currentItem } from '@/domain/queue';
import type { Track } from '@/domain/track';
import { player, usePlayer } from '@/features/player';
import { SortableList } from '@/ui/SortableList';
import { useEntrance } from '@/ui/useEntrance';
import { TrackActions } from '../sheets/TrackActions';
import { TrackRow } from './TrackRow';

export interface TrackListProps {
  tracks: readonly Track[];
  /** Playlist que se está viendo: se pueden quitar temas de ella, y lo que suene suma a su carpeta. */
  collectionId?: string;
  onMove?: (from: number, to: number) => void;
}

/** Tocar un tema reproduce la lista completa desde ahí. */
export function TrackList({ tracks, collectionId, onMove }: TrackListProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const entrance = useEntrance();
  const currentTrackId = usePlayer((state) => currentItem(state.queue)?.trackId);
  const selected = tracks.find((track) => track.id === selectedId);
  const ids = tracks.map((track) => track.id);

  const row = (track: Track, index: number, handle?: ReactNode) => (
    <TrackRow
      track={track}
      isCurrent={track.id === currentTrackId}
      handle={handle}
      onPlay={() => player.playTracks(ids, index, { playlistId: collectionId })}
      onMore={() => setSelectedId(track.id)}
    />
  );

  return (
    <>
      {onMove ? (
        <SortableList entries={tracks} onMove={onMove}>
          {(track, handle, index) => row(track, index, handle)}
        </SortableList>
      ) : (
        <ul className={`${entrance} -mx-2`}>
          {tracks.map((track, index) => (
            <li key={track.id} className="[contain-intrinsic-size:auto_60px] [content-visibility:auto]">
              {row(track, index)}
            </li>
          ))}
        </ul>
      )}
      {selected && <TrackActions track={selected} collectionId={collectionId} onClose={() => setSelectedId(null)} />}
    </>
  );
}
