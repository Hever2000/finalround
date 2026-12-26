import { useTranslation } from 'react-i18next';
import { Range } from '@/ui/Range';
import { player, usePlayer } from '../player';

/** Solo donde el sistema permite cambiarlo; en iPhone no aparece. */
export function VolumeControl() {
  const { t } = useTranslation();
  const volume = usePlayer((state) => state.volume);
  if (!player.volumeAdjustable) return null;
  return (
    <Range
      label={t('player.volume')}
      valueText={`${Math.round(volume * 100)}%`}
      value={volume}
      max={1}
      step={0.01}
      onChange={(value) => player.setVolume(value)}
    />
  );
}
