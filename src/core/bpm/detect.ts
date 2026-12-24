import { analyzeChannelData } from 'realtime-bpm-analyzer/node';
import type { TempoRange } from '@/domain/tempo';
import { combineReadings, type Reading, type TempoEstimate } from '@/domain/tempoEstimate';
import { pulseStrength } from './pulse';

/** Único archivo que conoce la biblioteca de análisis: para cambiarla alcanza con reescribir `readTempo`. */

export const MIN_ANALYSIS_SEC = 6;
export const WINDOW_SEC = 12;
const MAX_WINDOWS = 12;
/** Distancia mínima entre comienzos de tramos en una canción corta. */
const MIN_STEP_SEC = 3;
/** Unos -56 dB: por debajo se considera silencio. */
const SILENCE_RMS = 0.0015;

export function isSilent(samples: Float32Array): boolean {
  let energy = 0;
  for (const sample of samples) energy += sample * sample;
  return Math.sqrt(energy / Math.max(1, samples.length)) < SILENCE_RMS;
}

export async function readTempo(samples: Float32Array, sampleRate: number, tempoRange: TempoRange): Promise<Reading> {
  const reading = await analyzeChannelData(samples, sampleRate, { tempoRange });
  if (!reading) return { bpm: null, strength: 0 };
  // La biblioteca siempre propone algún tempo, incluso para un ruido: el pulso se mide aparte.
  return { bpm: reading.bpmExact, strength: pulseStrength(samples, sampleRate, reading.bpmExact) };
}

/** Comienzos de los tramos, repartidos por toda la canción y no solo en la introducción. */
export function windowStarts(durationSec: number): number[] {
  const room = durationSec - WINDOW_SEC;
  if (room <= 0) return [0];
  const count = Math.min(MAX_WINDOWS, Math.floor(room / MIN_STEP_SEC) + 1);
  return count === 1 ? [room / 2] : Array.from({ length: count }, (_, index) => (room * index) / (count - 1));
}

/** `null`: no se pudo determinar un tempo. */
export async function estimateTempo(
  samples: Float32Array,
  sampleRate: number,
  range: TempoRange,
  onProgress: (done: number, total: number) => void = () => undefined,
): Promise<TempoEstimate | null> {
  const durationSec = samples.length / sampleRate;
  if (durationSec < MIN_ANALYSIS_SEC) return null;
  const starts = windowStarts(durationSec);
  const readings: Reading[] = [];
  for (const [index, start] of starts.entries()) {
    const from = Math.floor(start * sampleRate);
    const window = samples.subarray(from, from + WINDOW_SEC * sampleRate);
    if (!isSilent(window)) readings.push(await readTempo(window, sampleRate, range));
    onProgress(index + 1, starts.length);
  }
  return combineReadings(readings);
}
