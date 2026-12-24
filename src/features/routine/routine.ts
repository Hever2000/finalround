import i18next from 'i18next';
import { useStore } from 'zustand';
import { danceArtwork, getAudioEngine } from '@/core/audio';
import { getAudioBlob, saveWorkout } from '@/core/db';
import { createId } from '@/core/id';
import { renderSimulation } from '@/core/render';
import { keepScreenAwake } from '@/core/wakeLock';
import { describeFinal } from '@/features/simulator';
import { RoutineController, isRoutineActive, type RoutineState } from './RoutineController';

export const routine = new RoutineController({
  engine: getAudioEngine(),
  render: renderSimulation,
  getBlob: getAudioBlob,
  saveWorkout,
  keepScreenAwake,
  createId,
  now: Date.now,
  random: Math.random,
  describe: ({ segment, song }, item, name) => {
    const album = name ?? i18next.t('routine.title');
    if (item.kind === 'final') {
      return { ...describeFinal(item.plan.songs, segment?.kind ?? 'dance', segment?.dance ?? 0), album };
    }
    const { danceId, title, artist } = song;
    return { title, artist: danceId ? i18next.t(`dances.${danceId}`) : artist, album, artwork: [danceArtwork(danceId)] };
  },
});

export function useRoutine<T>(selector: (state: RoutineState) => T): T {
  return useStore(routine.store, selector);
}

export const useRoutineActive = (): boolean => useRoutine(isRoutineActive);
