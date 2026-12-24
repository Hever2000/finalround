import { useTranslation } from 'react-i18next';
import type { Track } from '@/domain/track';
import { player } from '@/features/player';
import { Button } from '@/ui/Button';
import { PlayIcon, ShuffleIcon } from '@/ui/icons';

export function PlayButtons({ tracks }: { tracks: readonly Track[] }) {
  const { t } = useTranslation();
  if (tracks.length === 0) return null;
  const ids = tracks.map((track) => track.id);
  return (
    <>
      <Button icon={<PlayIcon />} onClick={() => player.playTracks(ids)}>
        {t('library.play')}
      </Button>
      <Button variant="secondary" icon={<ShuffleIcon />} onClick={() => player.playTracks(ids, 0, { shuffle: true })}>
        {t('library.shuffle')}
      </Button>
    </>
  );
}
