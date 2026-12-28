import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { searchTracks, sortByTitle } from '@/domain/library';
import type { Track } from '@/domain/track';
import { Artwork } from '@/features/artwork';
import { Sheet } from '@/ui/Sheet';
import { SearchBox } from '../components/SearchBox';
import { useLibrary } from '../useLibrary';

interface PickTrackSheetProps {
  title: string;
  onPick: (track: Track) => void;
  onClose: () => void;
}

/** Elegir una sola canción de toda la biblioteca. */
export function PickTrackSheet({ title, onPick, onClose }: PickTrackSheetProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const tracks = useLibrary()?.tracks;
  if (!tracks) return null;
  const visible = searchTracks(sortByTitle(tracks), query);
  return (
    <Sheet title={title} onClose={onClose}>
      {tracks.length === 0 ? (
        <p className="text-muted">{t('library.empty.all')}</p>
      ) : (
        <>
          <SearchBox value={query} onChange={setQuery} />
          {visible.length === 0 && <p className="text-muted">{t('library.noResults', { query })}</p>}
          <ul className="-mx-2 -mt-3">
            {visible.map((track) => (
              <li key={track.id} className="[contain-intrinsic-size:auto_56px] [content-visibility:auto]">
                <button type="button" onClick={() => onPick(track)} className="flex min-h-14 w-full items-center gap-3 rounded-md px-2 text-left -outline-offset-2 hover:bg-raised">
                  <Artwork track={track} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{track.title}</span>
                    <span className="block truncate text-sm text-muted">
                      {track.danceId ? t(`dances.${track.danceId}`) : t('library.noDance')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
