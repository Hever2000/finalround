/** Lectura de un tramo. `bpm: null`: no se encontró ningún tempo. */
export interface Reading {
  bpm: number | null;
  /** Regularidad del pulso a ese tempo: 0 nada, 1 idéntico en cada pulso. */
  strength: number;
}

export type Confidence = 'high' | 'medium' | 'low';

export interface TempoEstimate {
  /** Pulsos por minuto. */
  bpm: number;
  /** Extremos entre los tramos que coinciden. */
  low: number;
  high: number;
  /** El tempo cambia a lo largo de la canción. */
  varies: boolean;
  /** Tramos que coinciden, sobre los analizados con sonido. */
  agreeing: number;
  total: number;
  strength: number;
  confidence: Confidence;
}

/*
 * Umbrales medidos con música y ruido sintéticos (docs/arquitectura.md). Lo que
 * mejor separa música de ruido es que tramos distintos den el mismo tempo: sin
 * pulso coincidieron hasta 5 de 12, y con pulso casi siempre 8 o más.
 */
const MIN_AGREEMENT = 0.6;
const PULSE_FLOOR = 0.03;
/** Con pocos tramos, coincidir puede ser casualidad: además el pulso debe ser claro. */
const FEW_READINGS = 5;
const CLEAR_PULSE = 0.1;
const STRONG_PULSE = 0.2;

const SAME_TEMPO = 0.025;
/** Una deriva mayor que `STEADY_SPREAD` se acepta solo si avanza de a poco entre tramos seguidos. */
const STEADY_SPREAD = 0.05;
const MAX_DRIFT = 0.2;
const DRIFT_STEP = 0.04;
const NOTABLE_VARIATION = 0.03;

const near = (a: number, b: number, tolerance: number) => Math.abs(a / b - 1) <= tolerance;

/** El mismo pulso, contado en la octava de `reference`. */
export function foldNear(bpm: number, reference: number): number {
  return bpm * 2 ** -Math.round(Math.log2(bpm / reference));
}

/** Tempos cercanos a `reference`, en su octava. `tempos` y el resultado van en orden de tiempo. */
function clusterAround(tempos: readonly number[], reference: number): number[] {
  const folded = tempos.map((bpm) => foldNear(bpm, reference));
  const sorted = folded.toSorted((a, b) => a - b);
  let low = reference;
  let high = reference;
  for (const value of sorted) if (value > high && near(value, high, SAME_TEMPO)) high = value;
  for (const value of sorted.toReversed()) if (value < low && near(value, low, SAME_TEMPO)) low = value;
  const cluster = folded.filter((value) => value >= low && value <= high);
  const smooth = cluster.every((value, index) => index === 0 || near(value, cluster[index - 1]!, DRIFT_STEP));
  if (high / low - 1 <= STEADY_SPREAD || (smooth && high / low - 1 <= MAX_DRIFT)) return cluster;
  return folded.filter((value) => near(value, reference, SAME_TEMPO));
}

function median(sorted: readonly number[]): number {
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * Une las lecturas de varios tramos, en orden de tiempo, en un solo tempo.
 * `null` si no alcanzan para afirmar ninguno. Pasar solo tramos con sonido.
 */
export function combineReadings(readings: readonly Reading[]): TempoEstimate | null {
  const pulsed = readings.filter((reading): reading is { bpm: number; strength: number } => reading.bpm !== null && reading.strength >= PULSE_FLOOR);
  const tempos = pulsed.map(({ bpm }) => bpm);
  let best: number[] = [];
  let bestDirect = 0;
  for (const reference of tempos) {
    const cluster = clusterAround(tempos, reference);
    // Entre octavas empatadas gana la que más tramos leyeron directamente.
    const direct = tempos.filter((bpm) => bpm >= Math.min(...cluster) && bpm <= Math.max(...cluster)).length;
    if (cluster.length > best.length || (cluster.length === best.length && direct > bestDirect)) {
      best = cluster;
      bestDirect = direct;
    }
  }
  if (best.length === 0) return null;
  const agreement = best.length / readings.length;
  const strength = pulsed.reduce((sum, reading) => sum + reading.strength, 0) / pulsed.length;
  if (agreement < MIN_AGREEMENT || (best.length < FEW_READINGS && strength < CLEAR_PULSE)) return null;

  const sorted = best.toSorted((a, b) => a - b);
  const bpm = median(sorted);
  const low = sorted[0]!;
  const high = sorted.at(-1)!;
  return {
    bpm,
    low,
    high,
    varies: high / low - 1 > NOTABLE_VARIATION,
    agreeing: best.length,
    total: readings.length,
    strength,
    confidence: confidenceOf(best.length, agreement, strength),
  };
}

function confidenceOf(agreeing: number, agreement: number, strength: number): Confidence {
  if (agreeing < FEW_READINGS || strength < CLEAR_PULSE) return 'low';
  if (agreement >= 0.8 && strength >= STRONG_PULSE) return 'high';
  return agreement >= 0.75 ? 'medium' : 'low';
}

export type LiveStatus = 'listening' | 'settling' | 'stable' | 'unclear';

export interface LiveTempo {
  status: LiveStatus;
  estimate: TempoEstimate | null;
}

/** Lecturas en vivo que se consideran, una por segundo. */
export const LIVE_WINDOW = 8;
const STABLE_READINGS = 5;

/**
 * Estabiliza el tempo en vivo: una lectura suelta distinta no cambia el valor.
 * Si la música cambia de verdad, el valor sigue cuando la mayoría coincide.
 * Las lecturas seguidas comparten audio y coinciden más de lo que merecen, así
 * que siempre se exige un pulso claro y la confianza nunca llega a alta.
 */
export function stabilize(history: readonly Reading[]): LiveTempo {
  const recent = history.slice(-LIVE_WINDOW).map((reading) => (reading.strength < CLEAR_PULSE ? { bpm: null, strength: 0 } : reading));
  const estimate = combineReadings(recent);
  if (!estimate) return { status: recent.length < STABLE_READINGS ? 'listening' : 'unclear', estimate: null };
  const capped: TempoEstimate = estimate.confidence === 'high' ? { ...estimate, confidence: 'medium' } : estimate;
  return { status: estimate.agreeing >= STABLE_READINGS ? 'stable' : 'settling', estimate: capped };
}
