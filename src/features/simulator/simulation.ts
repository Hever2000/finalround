import i18next from 'i18next';
import { useStore } from 'zustand';
import { danceArtwork, getAudioEngine } from '@/core/audio';
import { renderSimulation } from '@/core/render';
import { keepScreenAwake } from '@/core/wakeLock';
import { SimulationController, isSimulationActive, type SimulationState } from './SimulationController';

export const simulation = new SimulationController({
  engine: getAudioEngine(),
  render: renderSimulation,
  keepScreenAwake,
  describe: (songs, kind, dance) => {
    const album = i18next.t('simulator.title');
    if (kind === 'rest') {
      const { danceId } = songs[dance + 1]!;
      const artist = i18next.t('simulator.nextDance', { dance: i18next.t(`dances.${danceId}`) });
      return { title: i18next.t('simulator.rest'), artist, album, artwork: [danceArtwork(danceId)] };
    }
    const song = songs[dance]!;
    return { title: song.title, artist: i18next.t(`dances.${song.danceId}`), album, artwork: [danceArtwork(song.danceId)] };
  },
});

export function useSimulation<T>(selector: (state: SimulationState) => T): T {
  return useStore(simulation.store, selector);
}

export const useSimulationActive = (): boolean => useSimulation(isSimulationActive);
