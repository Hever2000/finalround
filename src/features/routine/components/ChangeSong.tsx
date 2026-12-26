import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { songsFor, type RoutinePosition } from '@/domain/routineRun';
import { useLibrary } from '@/features/library';
import { TrackChoices } from '@/features/simulator';
import { Button } from '@/ui/Button';
import { QueueIcon, ShuffleIcon } from '@/ui/icons';
import { Sheet } from '@/ui/Sheet';
import { routine } from '../routine';

/** Otra canción para la misma actividad: al azar, de un toque, o elegida. */
export function ChangeSong({ position: { block, blockIndex, song } }: { position: RoutinePosition }) {
  const { t } = useTranslation();
  /** La actividad para la que se abrió el panel: si empieza otra, sus canciones ya no sirven. */
  const [choosingFor, setChoosingFor] = useState<number | null>(null);
  const tracks = useLibrary()?.tracks;
  const choices = tracks ? songsFor(block, tracks) : [];
  const alone = !choices.some(({ id }) => id !== song.trackId);
  const close = () => setChoosingFor(null);
  return (
    <div className="mb-3">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" icon={<ShuffleIcon />} disabled={alone} onClick={() => void routine.changeSong(tracks!)}>
          {t('routine.randomSong')}
        </Button>
        <Button variant="secondary" icon={<QueueIcon />} disabled={alone} onClick={() => setChoosingFor(blockIndex)}>
          {t('routine.chooseSong')}
        </Button>
      </div>
      {tracks && alone && <p className="mt-2 text-center text-sm text-muted">{t('routine.onlySong')}</p>}
      {tracks && choosingFor === blockIndex && (
        <Sheet title={t('routine.chooseSong')} onClose={close}>
          <TrackChoices
            tracks={choices}
            selectedId={song.trackId}
            onPick={(trackId) => {
              if (trackId !== song.trackId) void routine.changeSong(tracks, trackId);
              close();
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
