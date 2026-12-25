import type { DayKey } from './calendar';
import { DANCES, DISCIPLINES, type DanceId, type Discipline } from './dances';
import type { Workout } from './workout';

export interface DanceTime {
  danceId: DanceId;
  seconds: number;
}

export interface Practice {
  totalSec: number;
  /** Solo los que se practicaron, de mayor a menor. */
  dances: DanceTime[];
  finals: number;
  /** Entrenamientos completos hechos de punta a punta. */
  completed: number;
}

export interface SongRank {
  trackId: string;
  title: string;
  plays: number;
}

export interface OverallStats extends Practice {
  days: number;
  disciplines: Record<Discipline, number>;
  songs: SongRank[];
}

function summarize(workouts: readonly Workout[]): Practice {
  const seconds = (danceId: DanceId) => workouts.reduce((sum, { dances }) => sum + (dances[danceId] ?? 0), 0);
  return {
    totalSec: workouts.reduce((sum, { totalSec }) => sum + totalSec, 0),
    dances: DANCES.map(({ id }) => ({ danceId: id, seconds: seconds(id) }))
      .filter((dance) => dance.seconds > 0)
      .toSorted((a, b) => b.seconds - a.seconds),
    finals: workouts.reduce((sum, { finals }) => sum + finals, 0),
    completed: workouts.filter(({ completed }) => completed).length,
  };
}

export function practiceByDay(workouts: readonly Workout[]): Map<DayKey, Practice> {
  const byDay = new Map<DayKey, Workout[]>();
  for (const workout of workouts) byDay.set(workout.day, [...(byDay.get(workout.day) ?? []), workout]);
  return new Map([...byDay].map(([day, ofDay]) => [day, summarize(ofDay)]));
}

export function overallStats(workouts: readonly Workout[]): OverallStats {
  const practice = summarize(workouts);
  const songs = new Map<string, SongRank>();
  // En orden de fecha: queda el último título.
  for (const workout of workouts.toSorted((a, b) => a.startedAt - b.startedAt)) {
    for (const [trackId, { title, plays }] of Object.entries(workout.songs)) {
      songs.set(trackId, { trackId, title, plays: plays + (songs.get(trackId)?.plays ?? 0) });
    }
  }
  const disciplineOf = new Map(DANCES.map(({ id, discipline }) => [id, discipline]));
  const disciplines = Object.fromEntries(
    DISCIPLINES.map((discipline) => [
      discipline,
      practice.dances.reduce((sum, { danceId, seconds }) => sum + (disciplineOf.get(danceId) === discipline ? seconds : 0), 0),
    ]),
  ) as Record<Discipline, number>;
  return {
    ...practice,
    days: new Set(workouts.map(({ day }) => day)).size,
    disciplines,
    songs: [...songs.values()].toSorted((a, b) => b.plays - a.plays || a.title.localeCompare(b.title)),
  };
}
