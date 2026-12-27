import i18next from 'i18next';
import { useStore } from 'zustand';
import { danceArtwork, getAudioEngine } from '@/core/audio';
import { getAudioBlob } from '@/core/db';
import { practice } from '@/core/practice';
import { renderSimulation } from '@/core/render';
import { keepScreenAwake } from '@/core/wakeLock';
import { describeFinal } from '@/features/simulator';
import { RoutineController, isRoutineActive, type RoutineState } from './RoutineController';

export const routine = new RoutineController({
  engine: getAudioEngine(),
  render: renderSimulation,
  getBlob: getAudioBlob,
  recorder: practice,
  keepScreenAwake,
  random: Math.random,
  now: Date.now,
  describe: ({ block, segment, song }, item, name) => {
    const album = name ?? i18next.t('routine.title');
    if (item.kind === 'final') {
      return { ...describeFinal(item.plan.songs, segment?.kind ?? 'dance', segment?.dance ?? 0), album };
    }
    const { danceId, title, artist } = song;
    // De una playlist propia importa cuál es, no a qué baile pertenece cada canción.
    if (block.kind === 'playlist') return { title, artist: artist || block.origin.playlist.name, album, artwork: [danceArtwork(danceId)] };
    return { title, artist: danceId ? i18next.t(`dances.${danceId}`) : artist, album, artwork: [danceArtwork(danceId)] };
  },
});

export function useRoutine<T>(selector: (state: RoutineState) => T): T {
  return useStore(routine.store, selector);
}

export const useRoutineActive = (): boolean => useRoutine(isRoutineActive);
