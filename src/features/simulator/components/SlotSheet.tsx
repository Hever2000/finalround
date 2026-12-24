import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { searchTracks, sortByTitle, tracksOfDance } from '@/domain/library';
import { DURATION_LIMITS, editSlot, type ResolvedSlot, type SimulationSlot } from '@/domain/simulation';
import type { Track } from '@/domain/track';
import { Artwork } from '@/features/artwork';
import { SearchBox, openImport } from '@/features/library';
import { Button } from '@/ui/Button';
import { CheckIcon, ImportIcon } from '@/ui/icons';
import { Sheet } from '@/ui/Sheet';
import { updateSetup } from '../setupStore';
import { DurationField } from './DurationField';

interface SlotSheetProps {
  slot: ResolvedSlot;
  tracks: readonly Track[];
  onClose: () => void;
}

/** Duración y canción de un baile. Elegir la canción cierra el panel. */
export function SlotSheet({ slot, tracks, onClose }: SlotSheetProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const candidates = sortByTitle(tracksOfDance(tracks, slot.danceId));
  const visible = searchTracks(candidates, query);
  const edit = (changes: Partial<SimulationSlot>) => updateSetup((setup) => editSlot(setup, slot.danceId, changes));

  return (
    <Sheet title={t(`dances.${slot.danceId}`)} onClose={onClose}>
      <DurationField
        label={t('simulator.danceDuration')}
        value={slot.durationSec}
        limits={DURATION_LIMITS}
        step={5}
        onChange={(durationSec) => edit({ durationSec })}
      />
      {candidates.length === 0 ? (
        <div className="mt-3 border-t border-line pt-4">
          <p className="text-muted">{t('simulator.noSongsBody')}</p>
          <Button
            className="mt-4 w-full"
            icon={<ImportIcon />}
            onClick={() => {
              onClose();
              openImport({ danceId: slot.danceId });
            }}
          >
            {t('library.importSongs')}
          </Button>
        </div>
      ) : (
        <div className="mt-3">
          <SearchBox value={query} onChange={setQuery} />
          {visible.length === 0 && <p className="text-muted">{t('library.noResults', { query })}</p>}
          <ul className="-mx-2 -mt-3">
            {visible.map((track) => {
              const selected = track.id === slot.trackId;
              return (
                <li key={track.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      edit({ trackId: track.id });
                      onClose();
                    }}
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
        </div>
      )}
    </Sheet>
  );
}
