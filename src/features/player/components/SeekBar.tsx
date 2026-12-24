import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { Range } from '@/ui/Range';
import { player, usePlayer } from '../player';

export function SeekBar({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  // Mientras se arrastra manda el dedo; se busca una sola vez, al soltar.
  const [dragging, setDragging] = useState<number | null>(null);
  const shown = Math.min(dragging ?? currentTime, duration);

  const commit = () => {
    if (dragging === null) return;
    player.seek(dragging);
    setDragging(null);
  };

  const elapsed = <span className="tabular text-xs text-muted">{formatTime(shown)}</span>;
  const total = <span className="tabular text-xs text-muted">{formatTime(duration)}</span>;
  const range = (
    <Range
      label={t('player.progress')}
      valueText={t('player.progressValue', { current: formatTime(shown), total: formatTime(duration) })}
      value={shown}
      max={duration}
      step={0.1}
      disabled={duration === 0}
      onChange={setDragging}
      onCommit={commit}
    />
  );

  if (compact) {
    return (
      <div className="flex items-center gap-3">
        {elapsed}
        {range}
        {total}
      </div>
    );
  }
  return (
    <div>
      {range}
      <div className="-mt-2 flex justify-between">
        {elapsed}
        {total}
      </div>
    </div>
  );
}
