import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { getAudioEngine } from '@/core/audio';
import { applyUpdate, updateStore } from '@/core/pwa';
import { useImportStore } from '@/features/library';
import { useSimulationActive } from '@/features/simulator';
import { Button } from '@/ui/Button';

const engine = getAudioEngine();
const subscribe = (listener: () => void) => engine.onPlayingChange(listener);

/** Recargar cortaría el audio, una importación o una simulación en pausa: espera a que terminen. */
export function UpdateBanner() {
  const { t } = useTranslation();
  const ready = useStore(updateStore, (state) => state.ready);
  const playing = useSyncExternalStore(subscribe, () => engine.isPlaying());
  const importing = useImportStore((state) => state.running);
  const simulating = useSimulationActive();
  if (!ready || importing || simulating) return null;
  return (
    <div role="status" className="flex min-h-13 items-center justify-between gap-3 bg-raised px-4 py-1 text-sm">
      <p>{t(playing ? 'update.waiting' : 'update.ready')}</p>
      {!playing && <Button onClick={() => void applyUpdate()}>{t('update.apply')}</Button>}
    </div>
  );
}
