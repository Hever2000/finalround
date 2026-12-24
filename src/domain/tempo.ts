import type { DanceId } from './dances';
import { getDance } from './dances';
import type { Track } from './track';

/*
 * Dos unidades, y una sola se muestra:
 * - `beats`: pulsos por minuto, lo que se mide y se guarda en `Track.bpm`, sin redondear.
 * - BPM de baile: compases por minuto, siempre entero. Es el único número de la interfaz.
 */

export interface TempoRange {
  min: number;
  max: number;
}

/** Sin baile se cuenta en 4/4. */
const DEFAULT_BEATS_PER_BAR = 4;

/** Límites de la corrección a mano, en BPM de baile. */
export const MANUAL_BPM_LIMITS: TempoRange = { min: 10, max: 100 };

const beatsPerBarOf = (danceId: DanceId | null): number => (danceId ? getDance(danceId).beatsPerBar : DEFAULT_BEATS_PER_BAR);

/** De pulsos por minuto al BPM que se muestra. La mitad exacta redondea hacia arriba. */
export function toDanceBpm(beats: number, danceId: DanceId | null): number {
  // El margen absorbe el error binario: 31,5 calculado como 31,499999999 también sube.
  return Math.floor(beats / beatsPerBarOf(danceId) + 0.5 + 1e-9);
}

/** Pulsos por minuto que se muestran como `danceBpm` para ese baile. */
export const toBeats = (danceBpm: number, danceId: DanceId | null): number => danceBpm * beatsPerBarOf(danceId);

/**
 * BPM alrededor de los cuales se busca el tempo de cada baile. Solo decide la
 * octava; la comparación con un reglamento usa domain/regulations.
 */
const TYPICAL_BPM: Record<DanceId, number> = {
  samba: 51,
  chaChaCha: 31,
  rumba: 26,
  pasoDoble: 60,
  jive: 43,
  slowWaltz: 29,
  tango: 32,
  vienneseWaltz: 59,
  slowFoxtrot: 29,
  quickstep: 51,
};

/** Algo más de media octava hacia cada lado: siempre entra una octava completa. */
const HALF_OCTAVE = 1.42;

/** Pulsos por minuto entre los que se busca el tempo de un baile. */
export function searchRange(danceId: DanceId): TempoRange {
  const center = toBeats(TYPICAL_BPM[danceId], danceId);
  return { min: center / HALF_OCTAVE, max: center * HALF_OCTAVE };
}

/** Lleva una medición, en pulsos, a la octava del baile. El doble y la mitad son el mismo pulso contado distinto. */
export function interpretFor(beats: number, danceId: DanceId): number {
  if (!(beats > 0)) return beats;
  const { min, max } = searchRange(danceId);
  let result = beats;
  while (result < min) result *= 2;
  while (result > max) result /= 2;
  return result;
}

/**
 * BPM guardado de una canción, según su baile actual. Lo analizado se lleva a la
 * octava del baile: pudo medirse antes de elegirlo. Lo marcado o escrito a mano
 * se respeta tal cual.
 */
export function savedDanceBpm({ bpm, bpmSource, danceId }: Pick<Track, 'bpm' | 'bpmSource' | 'danceId'>): number | null {
  if (bpm === null) return null;
  return toDanceBpm(bpmSource === 'analysis' && danceId ? interpretFor(bpm, danceId) : bpm, danceId);
}

/** Lo que escribe la persona: un BPM de baile entero. `null` si no es posible. */
export function parseDanceBpm(text: string): number | null {
  if (!/^\d{1,3}$/.test(text.trim())) return null;
  const value = Number(text.trim());
  return value >= MANUAL_BPM_LIMITS.min && value <= MANUAL_BPM_LIMITS.max ? value : null;
}
