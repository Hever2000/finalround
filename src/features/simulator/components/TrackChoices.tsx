import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { searchTracks, sortByTitle } from '@/domain/library';
import type { Track } from '@/domain/track';
import { Artwork } from '@/features/artwork';
import { SearchBox } from '@/features/library';
import { CheckIcon } from '@/ui/icons';

interface TrackChoicesProps {
  tracks: readonly Track[];
  selectedId: string | null;
  onPick: (trackId: string) => void;
}

/** Elegir una sola canción, con búsqueda. */
export function TrackChoices({ tracks, selectedId, onPick }: TrackChoicesProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const visible = searchTracks(sortByTitle(tracks), query);
  return (
    <>
      <SearchBox value={query} onChange={setQuery} />
      {visible.length === 0 && <p className="text-muted">{t('library.noResults', { query })}</p>}
      <ul className="-mx-2 -mt-3">
        {visible.map((track) => {
          const selected = track.id === selectedId;
          return (
            <li key={track.id}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onPick(track.id)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-raised ${selected ? 'bg-raised' : ''}`}
              >
                <Artwork track={track} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{track.title}</span>
                  <span className="block truncate text-sm text-muted">{track.artist || t('library.unknownArtist')}</span>
                </span>
                {selected && <CheckIcon className="size-5 shrink-0" />}
                <span className="tabular text-sm text-muted">{formatTime(track.durationSec)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
