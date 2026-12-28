import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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
  // Las filas reciben siempre la misma función, que reproduce la lista de ahora.
  const shown = useRef({ tracks, collectionId });
  useLayoutEffect(() => {
    shown.current = { tracks, collectionId };
  });
  const play = useCallback((index: number) => {
    const { tracks: list, collectionId: playlistId } = shown.current;
    player.playTracks(list.map((track) => track.id), index, { playlistId });
  }, []);

  const row = (track: Track, index: number, handle?: ReactNode) => (
    <TrackRow
      track={track}
      index={index}
      isCurrent={track.id === currentTrackId}
      handle={handle}
      onPlay={play}
      onMore={setSelectedId}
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
