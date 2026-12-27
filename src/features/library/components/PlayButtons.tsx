import { useTranslation } from 'react-i18next';
import type { Track } from '@/domain/track';
import { player } from '@/features/player';
import { Button } from '@/ui/Button';
import { PlayIcon, ShuffleIcon } from '@/ui/icons';

interface PlayButtonsProps {
  tracks: readonly Track[];
  /** Playlist propia que se está viendo. */
  playlistId?: string;
  /** En el teléfono, «Mezclar» muestra solo el icono: deja lugar para más botones en la fila. */
  compact?: boolean;
}

export function PlayButtons({ tracks, playlistId, compact }: PlayButtonsProps) {
  const { t } = useTranslation();
  if (tracks.length === 0) return null;
  const ids = tracks.map((track) => track.id);
  return (
    <>
      <Button icon={<PlayIcon />} onClick={() => player.playTracks(ids, 0, { playlistId })}>
        {t('library.play')}
      </Button>
      <Button
        variant="secondary"
        className={compact ? 'max-sm:px-3!' : ''}
        icon={<ShuffleIcon />}
        onClick={() => player.playTracks(ids, 0, { shuffle: true, playlistId })}
      >
        <span className={compact ? 'max-sm:sr-only' : ''}>{t('library.shuffle')}</span>
      </Button>
    </>
  );
}
