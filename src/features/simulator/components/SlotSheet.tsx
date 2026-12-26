import { useTranslation } from 'react-i18next';
import { HIGHLIGHT_NUMBERS, endsAtHighlight, type HighlightNumber } from '@/domain/highlights';
import { DURATION_LIMITS, editSlot, type ResolvedSlot, type SimulationSlot } from '@/domain/simulation';
import type { Track } from '@/domain/track';
import { DurationField } from '@/ui/DurationField';
import { Segmented } from '@/ui/Segmented';
import { Sheet } from '@/ui/Sheet';
import { updateSetup, useSetupStore } from '../setupStore';
import { SongPicker } from './SongPicker';

interface SlotSheetProps {
  slot: ResolvedSlot;
  tracks: readonly Track[];
  onClose: () => void;
}

/** Cuándo termina un baile y con qué canción. Elegir la canción cierra el panel. */
export function SlotSheet({ slot, tracks, onClose }: SlotSheetProps) {
  const { t } = useTranslation();
  const edit = (changes: Partial<SimulationSlot>) => updateSetup((setup) => editSlot(setup, slot.danceId, changes));

  return (
    <Sheet title={t(`dances.${slot.danceId}`)} onClose={onClose}>
      {endsAtHighlight(slot.danceId) ? (
        <HighlightField />
      ) : (
        <DurationField
          label={t('simulator.danceDuration')}
          value={slot.durationSec}
          limits={DURATION_LIMITS}
          step={5}
          onChange={(durationSec) => edit({ durationSec })}
        />
      )}
      <div className="mt-3">
        <SongPicker danceId={slot.danceId} tracks={tracks} selectedId={slot.trackId} onPick={(trackId) => edit({ trackId })} onClose={onClose} />
      </div>
    </Sheet>
  );
}

/** Es de la final, no de la canción: vale también si después se elige otra. */
function HighlightField() {
  const { t } = useTranslation();
  const highlight = useSetupStore((state) => state.drafts[state.discipline].highlight);
  return (
    <div>
      <p aria-hidden="true" className="mb-1.5">
        {t('simulator.highlight')}
      </p>
      <Segmented
        label={t('simulator.highlight')}
        options={HIGHLIGHT_NUMBERS.map((number) => ({ value: String(number), text: t(`simulator.highlightOrder.${number}`) }))}
        value={String(highlight)}
        onChange={(value) => updateSetup((setup) => ({ ...setup, highlight: Number(value) as HighlightNumber }))}
      />
      <p className="mt-2 text-sm text-muted">{t('simulator.highlightHint')}</p>
    </div>
  );
}
