import type { DanceId } from './dances';
import { dayOf, type DayKey } from './calendar';

/** Desde dónde sonó: Música, una final suelta o un entrenamiento completo. */
export type WorkoutSource = 'library' | 'simulation' | 'routine';

export interface SongPlays {
  /** El de ese momento: la canción puede no estar más en la biblioteca. */
  title: string;
  plays: number;
}

/** Lo que sonó desde las playlists de una carpeta propia. */
export interface FolderTime {
  /** El de ese momento: la carpeta puede no existir más. */
  name: string;
  seconds: number;
  playlists: Record<string, { name: string; seconds: number }>;
  /** Qué parte de `seconds` también está en `Workout.dances`: una Samba que sonó desde esta carpeta. */
  dances: Partial<Record<DanceId, number>>;
}

/**
 * Lo practicado de una vez y en un solo día. Si pasa la medianoche, sigue en
 * otro registro: el historial no tiene que repartir nada.
 */
export interface Workout {
  id: string;
  startedAt: number;
  day: DayKey;
  source: WorkoutSource;
  /** Música que sonó de verdad: sin pausas, partes salteadas ni descansos. */
  totalSec: number;
  /** Incluye los bailes de las finales; el calentamiento no. */
  dances: Partial<Record<DanceId, number>>;
  /** Por id de carpeta propia. Vacío en lo registrado antes de la versión 8 de la base. */
  folders: Record<string, FolderTime>;
  /** Por canción. Vacío en lo registrado antes de la 0.4.0. */
  songs: Record<string, SongPlays>;
  /** Solo las que llegaron al final. */
  finals: number;
  routineName: string | null;
  /** Un entrenamiento completo que terminó solo, sin saltear actividades. */
  completed: boolean;
}

/** Como se guardaba hasta la 0.3.0: solo entrenamientos completos. */
export type LegacyWorkout = Omit<Workout, 'day' | 'source' | 'songs' | 'folders'>;

/** Las carpetas se suman aparte, en la versión 8 de la base. */
export function upgradeWorkout(workout: LegacyWorkout): Omit<Workout, 'folders'> {
  return { ...workout, day: dayOf(workout.startedAt), source: 'routine', songs: {} };
}
