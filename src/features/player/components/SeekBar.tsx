import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { currentItem } from '@/domain/queue';
import { Range } from '@/ui/Range';
import { player, usePlayer } from '../player';

export function SeekBar({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  // Mientras se arrastra manda el dedo; se busca una sola vez, al soltar.
  const itemId = usePlayer((state) => currentItem(state.queue)?.id);
  const [drag, setDrag] = useState<{ itemId: string | undefined; value: number } | null>(null);
  // Si el tema cambió con el dedo apoyado, ese arrastre ya no vale: era del anterior.
  const dragging = drag?.itemId === itemId ? (drag?.value ?? null) : null;
  const shown = Math.min(dragging ?? currentTime, duration);

  const commit = () => {
    if (dragging !== null) player.seek(dragging);
    setDrag(null);
  };
  // Un arrastre que el sistema cortó no avisa: el siguiente empieza de cero.
  const restart = () => setDrag(null);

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
      onChange={(value) => setDrag((started) => ({ itemId: started ? started.itemId : itemId, value }))}
      onCommit={commit}
    />
  );

  if (compact) {
    return (
      <div className="flex items-center gap-3" onPointerDown={restart}>
        {elapsed}
        {range}
        {total}
      </div>
    );
  }
  return (
    <div onPointerDown={restart}>
      {range}
      <div className="-mt-2 flex justify-between">
        {elapsed}
        {total}
      </div>
    </div>
  );
}
