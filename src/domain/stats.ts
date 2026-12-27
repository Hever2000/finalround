import type { DayKey } from './calendar';
import { DANCES, DISCIPLINES, type DanceId, type Discipline } from './dances';
import type { FolderTime, Workout } from './workout';

export interface DanceTime {
  danceId: DanceId;
  seconds: number;
}

export interface PlaylistTime {
  id: string | null;
  name: string;
  seconds: number;
}

/** Una parte del reparto. Cada segundo está en una sola. */
export type GroupTime =
  | { kind: 'discipline'; id: Discipline; seconds: number }
  | {
      kind: 'folder';
      id: string;
      /** El último con el que se registró. */
      name: string;
      seconds: number;
      /** De mayor a menor. Con id `null`, al final, lo que no salió de una sola playlist. */
      playlists: PlaylistTime[];
    };

export interface Practice {
  totalSec: number;
  /** Solo los que se practicaron, de mayor a menor. */
  dances: DanceTime[];
  /** Latin y Standard primero; después, las carpetas propias de mayor a menor. Solo lo practicado. */
  groups: GroupTime[];
  /** Lo que no es de ningún grupo: calentamientos y canciones sin baile ni carpeta. */
  unassignedSec: number;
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
  songs: SongRank[];
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

const DISCIPLINE_OF = new Map(DANCES.map(({ id, discipline }) => [id, discipline]));

/** Tolera un registro que no los traiga: sin esto, uno solo rompería la pantalla. */
const foldersOf = (workout: Workout): [string, FolderTime][] => Object.entries((workout as Partial<Workout>).folders ?? {});

/** Una Samba que sonó desde una carpeta propia es de esa carpeta, no de Latin. */
function groupTimes(workouts: readonly Workout[]): GroupTime[] {
  const disciplines = DISCIPLINES.map((discipline) => {
    const ofDiscipline = (dances: Workout['dances']) =>
      sum(Object.entries(dances).map(([id, seconds]) => (DISCIPLINE_OF.get(id as DanceId) === discipline ? seconds : 0)));
    const seconds = sum(workouts.map((workout) => ofDiscipline(workout.dances) - sum(foldersOf(workout).map(([, { dances }]) => ofDiscipline(dances)))));
    return { kind: 'discipline' as const, id: discipline, seconds };
  });

  const folders = new Map<string, { name: string; seconds: number; playlists: Map<string, PlaylistTime> }>();
  // En orden de fecha: quedan los últimos nombres.
  for (const [id, { name, seconds, playlists }] of workouts.toSorted((a, b) => a.startedAt - b.startedAt).flatMap(foldersOf)) {
    const folder = folders.get(id) ?? { name, seconds: 0, playlists: new Map<string, PlaylistTime>() };
    folder.name = name;
    folder.seconds += seconds;
    for (const [playlistId, playlist] of Object.entries(playlists)) {
      const before = folder.playlists.get(playlistId)?.seconds ?? 0;
      folder.playlists.set(playlistId, { id: playlistId, name: playlist.name, seconds: before + playlist.seconds });
    }
    folders.set(id, folder);
  }
  const custom = [...folders].map(([id, { name, seconds, playlists }]) => {
    const listed = [...playlists.values()].filter((playlist) => playlist.seconds > 0).toSorted((a, b) => b.seconds - a.seconds);
    const rest = seconds - sum(listed.map((playlist) => playlist.seconds));
    return { kind: 'folder' as const, id, name, seconds, playlists: rest > 0 ? [...listed, { id: null, name: '', seconds: rest }] : listed };
  });
  return [...disciplines, ...custom.toSorted((a, b) => b.seconds - a.seconds)].filter(({ seconds }) => seconds > 0);
}

/** Cada parte se guardó redondeada: una diferencia de hasta un segundo por parte no es tiempo sin asignar. */
function unassigned(workout: Workout): number {
  const folders = foldersOf(workout).map(([, folder]) => folder);
  const dances = Object.values(workout.dances);
  const overlap = sum(folders.flatMap((folder) => Object.values(folder.dances)));
  const seconds = workout.totalSec - sum(dances) - sum(folders.map((folder) => folder.seconds)) + overlap;
  return seconds > dances.length + folders.length ? seconds : 0;
}

/** Enteros que siempre suman 100: lo que falta va a los que más perdieron al redondear. */
export function percentages(seconds: readonly number[]): number[] {
  const total = sum(seconds);
  if (total <= 0) return seconds.map(() => 0);
  const exact = seconds.map((value) => (value / total) * 100);
  const result = exact.map(Math.floor);
  const byLoss = exact.map((value, index) => ({ index, loss: value - result[index]! })).toSorted((a, b) => b.loss - a.loss);
  for (const { index } of byLoss.slice(0, 100 - sum(result))) result[index]! += 1;
  return result;
}

function summarize(workouts: readonly Workout[]): Practice {
  const seconds = (danceId: DanceId) => sum(workouts.map(({ dances }) => dances[danceId] ?? 0));
  return {
    totalSec: sum(workouts.map(({ totalSec }) => totalSec)),
    dances: DANCES.map(({ id }) => ({ danceId: id, seconds: seconds(id) }))
      .filter((dance) => dance.seconds > 0)
      .toSorted((a, b) => b.seconds - a.seconds),
    groups: groupTimes(workouts),
    unassignedSec: sum(workouts.map(unassigned)),
    finals: sum(workouts.map(({ finals }) => finals)),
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
  return {
    ...practice,
    days: new Set(workouts.map(({ day }) => day)).size,
    songs: [...songs.values()].toSorted((a, b) => b.plays - a.plays || a.title.localeCompare(b.title)),
  };
}
