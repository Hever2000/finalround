import { positionAt, type Timeline } from '@/domain/timeline';
import { useSimulation } from './simulation';
import type { SimulationSong } from './SimulationController';

export interface SimulationPosition {
  timeline: Timeline;
  currentTime: number;
  resting: boolean;
  dance: number;
  song: SimulationSong;
  next: SimulationSong | null;
  /** Segundos enteros hacia arriba: la cuenta regresiva termina en 1, no en 0. */
  remaining: number;
}

/** En el descanso ya se anuncia el que viene. */
export const shownDance = ({ resting, song, next }: SimulationPosition) => (resting && next ? next : song).danceId;

/** Todo se deriva de la posición del audio. `null` mientras se prepara. */
export function useSimulationPosition(): SimulationPosition | null {
  const timeline = useSimulation((state) => state.timeline);
  const currentTime = useSimulation((state) => state.currentTime);
  const songs = useSimulation((state) => state.songs);
  if (!timeline) return null;
  const { segment, remainingSec } = positionAt(timeline, currentTime);
  return {
    timeline,
    currentTime,
    resting: segment.kind === 'rest',
    dance: segment.dance,
    song: songs[segment.dance]!,
    next: songs[segment.dance + 1] ?? null,
    remaining: Math.ceil(remainingSec),
  };
}
