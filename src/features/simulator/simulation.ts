import i18next from 'i18next';
import { useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import { danceArtwork, getAudioEngine } from '@/core/audio';
import { renderSimulation } from '@/core/render';
import { keepScreenAwake } from '@/core/wakeLock';
import { SimulationController, isSimulationActive, type SimulationDeps, type SimulationState } from './SimulationController';

/** Textos de la pantalla bloqueada durante una final, suelta o dentro de una rutina. */
export const describeFinal: SimulationDeps['describe'] = (songs, kind, dance) => {
  const album = i18next.t('simulator.title');
  if (kind === 'rest') {
    const { danceId } = songs[dance + 1]!;
    const artist = i18next.t('simulator.nextDance', { dance: i18next.t(`dances.${danceId}`) });
    return { title: i18next.t('simulator.rest'), artist, album, artwork: [danceArtwork(danceId)] };
  }
  const song = songs[dance]!;
  return { title: song.title, artist: i18next.t(`dances.${song.danceId}`), album, artwork: [danceArtwork(song.danceId)] };
};

const engine = getAudioEngine();

export const simulation = new SimulationController({
  engine,
  render: renderSimulation,
  keepScreenAwake,
  describe: describeFinal,
});

export function useSimulation<T>(selector: (state: SimulationState) => T): T {
  return useStore(simulation.store, selector);
}

const watchOwner = (listener: () => void) => engine.onOwnerChange(listener);

/** Hay una rutina en curso: hasta que termine no se puede empezar una final suelta. */
export const useRoutineInTheWay = (): boolean => useSyncExternalStore(watchOwner, () => engine.activeOwner === 'routine');

export const useSimulationActive = (): boolean => useSimulation(isSimulationActive);
