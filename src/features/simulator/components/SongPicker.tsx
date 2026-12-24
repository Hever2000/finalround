import { useTranslation } from 'react-i18next';
import type { DanceId } from '@/domain/dances';
import { tracksOfDance } from '@/domain/library';
import type { Track } from '@/domain/track';
import { openImport } from '@/features/library';
import { Button } from '@/ui/Button';
import { ImportIcon } from '@/ui/icons';
import { TrackChoices } from './TrackChoices';

interface SongPickerProps {
  danceId: DanceId;
  tracks: readonly Track[];
  selectedId: string | null;
  onPick: (trackId: string) => void;
  onClose: () => void;
}

/** La canción de un baile de la final. Elegirla, o ir a importar, cierra el panel. */
export function SongPicker({ danceId, tracks, selectedId, onPick, onClose }: SongPickerProps) {
  const { t } = useTranslation();
  const candidates = tracksOfDance(tracks, danceId);
  if (candidates.length > 0) {
    return (
      <TrackChoices
        tracks={candidates}
        selectedId={selectedId}
        onPick={(trackId) => {
          onPick(trackId);
          onClose();
        }}
      />
    );
  }
  return (
    <>
      <p className="text-muted">{t('simulator.noSongsBody')}</p>
      <Button
        className="mt-4 w-full"
        icon={<ImportIcon />}
        onClick={() => {
          onClose();
          openImport({ danceId });
        }}
      >
        {t('library.importSongs')}
      </Button>
    </>
  );
}
