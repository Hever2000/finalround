import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { getAudioEngine } from '@/core/audio';
import { applyUpdate, updateStore } from '@/core/pwa';
import { useImportStore } from '@/features/library';
import { useRoutineActive } from '@/features/routine';
import { useBackupRunning } from '@/features/settings';
import { useSimulationActive } from '@/features/simulator';
import { Button } from '@/ui/Button';

const engine = getAudioEngine();
const subscribe = (listener: () => void) => engine.onPlayingChange(listener);

/** Recargar cortaría el audio, una importación, una copia de seguridad, una simulación o una rutina en pausa: espera a que terminen. */
export function UpdateBanner() {
  const { t } = useTranslation();
  const ready = useStore(updateStore, (state) => state.ready);
  const playing = useSyncExternalStore(subscribe, () => engine.isPlaying());
  const importing = useImportStore((state) => state.running);
  const backingUp = useBackupRunning();
  const simulating = useSimulationActive();
  const training = useRoutineActive();
  if (!ready || importing || backingUp || simulating || training) return null;
  return (
    <div role="status" className="flex min-h-13 items-center justify-between gap-3 bg-raised py-1 pr-[calc(env(safe-area-inset-right)+1rem)] pl-[calc(env(safe-area-inset-left)+1rem)] text-sm">
      <p>{t(playing ? 'update.waiting' : 'update.ready')}</p>
      {!playing && <Button onClick={() => void applyUpdate()}>{t('update.apply')}</Button>}
    </div>
  );
}
