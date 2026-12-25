import type { DanceId } from './dances';
import { dayOf, type DayKey } from './calendar';

/** Desde dónde sonó: Música, una final suelta o un entrenamiento completo. */
export type WorkoutSource = 'library' | 'simulation' | 'routine';

export interface SongPlays {
  /** El de ese momento: la canción puede no estar más en la biblioteca. */
  title: string;
  plays: number;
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
  /** Por canción. Vacío en lo registrado antes de la 0.4.0. */
  songs: Record<string, SongPlays>;
  /** Solo las que llegaron al final. */
  finals: number;
  routineName: string | null;
  /** Un entrenamiento completo que terminó solo, sin saltear actividades. */
  completed: boolean;
}

/** Como se guardaba hasta la 0.3.0: solo entrenamientos completos. */
export type LegacyWorkout = Omit<Workout, 'day' | 'source' | 'songs'>;

export function upgradeWorkout(workout: LegacyWorkout): Workout {
  return { ...workout, day: dayOf(workout.startedAt), source: 'routine', songs: {} };
}
