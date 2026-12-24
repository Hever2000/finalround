import { useTranslation } from 'react-i18next';
import { tracksOfDance } from '@/domain/library';
import { DURATION_LIMITS, editSlot, type ResolvedSlot, type SimulationSlot } from '@/domain/simulation';
import type { Track } from '@/domain/track';
import { openImport } from '@/features/library';
import { Button } from '@/ui/Button';
import { ImportIcon } from '@/ui/icons';
import { Sheet } from '@/ui/Sheet';
import { updateSetup } from '../setupStore';
import { DurationField } from './DurationField';
import { TrackChoices } from './TrackChoices';

interface SlotSheetProps {
  slot: ResolvedSlot;
  tracks: readonly Track[];
  onClose: () => void;
}

/** Duración y canción de un baile. Elegir la canción cierra el panel. */
export function SlotSheet({ slot, tracks, onClose }: SlotSheetProps) {
  const { t } = useTranslation();
  const candidates = tracksOfDance(tracks, slot.danceId);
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
          <TrackChoices
            tracks={candidates}
            selectedId={slot.trackId}
            onPick={(trackId) => {
              edit({ trackId });
              onClose();
            }}
          />
        </div>
      )}
    </Sheet>
  );
}
