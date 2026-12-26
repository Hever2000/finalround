import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_RATE, MIN_RATE } from '@/domain/playbackRate';
import { IconButton } from './Button';
import { MinusIcon, PlusIcon } from './icons';
import { Range } from './Range';

const STEP = 0.01;

/** Lo que suena, visto desde el control. Tiene que ser siempre el mismo objeto. */
export interface SpeedTarget {
  setRate(rate: number): void;
  commitRate(): void;
  /** Mientras el control está a la vista. */
  prepareSpeed(visible: boolean): void;
}

export function SpeedControl({ rate, target }: { rate: number; target: SpeedTarget }) {
  const { t, i18n } = useTranslation();
  useEffect(() => {
    target.prepareSpeed(true);
    return () => target.prepareSpeed(false);
  }, [target]);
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
            target.setRate(1);
            target.commitRate();
          }}
          className="tabular min-h-11 rounded-md px-3 font-display text-xl font-bold hover:bg-raised disabled:hover:bg-transparent"
        >
          {label}
        </button>
      </div>
      <div className="flex items-center gap-1">
        <IconButton label={t('player.slower')} disabled={rate <= MIN_RATE} onClick={() => target.setRate(rate - STEP)}>
          <MinusIcon />
        </IconButton>
        <Range
          label={t('player.speed')}
          valueText={label}
          value={rate}
          min={MIN_RATE}
          max={MAX_RATE}
          step={STEP}
          onChange={(value) => target.setRate(value)}
          onCommit={() => target.commitRate()}
        />
        <IconButton label={t('player.faster')} disabled={rate >= MAX_RATE} onClick={() => target.setRate(rate + STEP)}>
          <PlusIcon />
        </IconButton>
      </div>
    </div>
  );
}
