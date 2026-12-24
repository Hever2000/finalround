import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/ui/Button';
import { MinusIcon, PlusIcon } from '@/ui/icons';
import { Range } from '@/ui/Range';
import { player, usePlayer } from '../player';
import { MAX_RATE, MIN_RATE } from '../PlayerController';

const STEP = 0.01;

export function SpeedControl() {
  const { t, i18n } = useTranslation();
  const rate = usePlayer((state) => state.rate);
  useEffect(() => {
    player.prepareSpeed(true);
    return () => player.prepareSpeed(false);
  }, []);
  const label = t('player.speedValue', {
    rate: rate.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  });
  return (
    <div>
      <div className="flex min-h-11 items-center justify-between">
        <span className="text-sm text-muted">{t('player.speed')}</span>
        <button
          type="button"
          title={t('player.resetSpeed')}
          aria-label={`${label}. ${t('player.resetSpeed')}`}
          disabled={rate === 1}
          onClick={() => {
            player.setRate(1);
            player.commitRate();
          }}
          className="tabular min-h-11 rounded-md px-3 font-display text-xl font-bold hover:bg-raised disabled:hover:bg-transparent"
        >
          {label}
        </button>
      </div>
      <div className="flex items-center gap-1">
        <IconButton label={t('player.slower')} disabled={rate <= MIN_RATE} onClick={() => player.setRate(rate - STEP)}>
          <MinusIcon />
        </IconButton>
        <Range
          label={t('player.speed')}
          valueText={label}
          value={rate}
          min={MIN_RATE}
          max={MAX_RATE}
          step={STEP}
          onChange={(value) => player.setRate(value)}
          onCommit={() => player.commitRate()}
        />
        <IconButton label={t('player.faster')} disabled={rate >= MAX_RATE} onClick={() => player.setRate(rate + STEP)}>
          <PlusIcon />
        </IconButton>
      </div>
    </div>
  );
}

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
