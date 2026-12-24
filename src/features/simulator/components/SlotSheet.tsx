import { useTranslation } from 'react-i18next';
import { DURATION_LIMITS, editSlot, type ResolvedSlot, type SimulationSlot } from '@/domain/simulation';
import type { Track } from '@/domain/track';
import { DurationField } from '@/ui/DurationField';
import { Sheet } from '@/ui/Sheet';
import { updateSetup } from '../setupStore';
import { SongPicker } from './SongPicker';

interface SlotSheetProps {
  slot: ResolvedSlot;
  tracks: readonly Track[];
  onClose: () => void;
}

/** Duración y canción de un baile. Elegir la canción cierra el panel. */
export function SlotSheet({ slot, tracks, onClose }: SlotSheetProps) {
  const { t } = useTranslation();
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
      <div className="mt-3">
        <SongPicker danceId={slot.danceId} tracks={tracks} selectedId={slot.trackId} onPick={(trackId) => edit({ trackId })} onClose={onClose} />
      </div>
    </Sheet>
  );
}
