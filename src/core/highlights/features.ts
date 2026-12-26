/** Cuadros por segundo: 10 ms alcanzan para ubicar un golpe. */
const FRAME_RATE = 100;
/** Filtros de un polo que separan graves, medios y agudos: un golpe en una banda no tapa a otra. */
const BAND_EDGES_HZ = [200, 1500];
const BANDS = BAND_EDGES_HZ.length + 1;

export interface Sensitivity {
  /** Cuánto se comprimen los niveles. Más alto, los sonidos débiles pesan más. */
  compression: number;
  /** Compara cada banda con sus propios pasajes fuertes; si no, con los de la canción. */
  perBand: boolean;
}

export const FINE: Sensitivity = { compression: 20, perBand: true };
/** Deja pasar unas castañuelas o un redoble suave dentro de la pausa. */
export const COARSE: Sensitivity = { compression: 6, perBand: false };

export interface Features {
  frameSec: number;
  /** Potencia media de cada cuadro. */
  power: Float32Array;
  /** Aumentos de energía: los ataques. */
  onsets: Float32Array;
}

/** Todo es relativo a los pasajes fuertes de la canción: no depende del volumen con que se grabó. */
export function extractFeatures(samples: Float32Array, sampleRate: number, tailSec: number, { compression, perBand }: Sensitivity): Features {
  const hop = Math.round(sampleRate / FRAME_RATE);
  const frames = Math.ceil(samples.length / hop);
  // La canción puede terminar en el golpe: lo que sigue es silencio.
  const total = frames + Math.ceil((tailSec * sampleRate) / hop);
  const coefficients = BAND_EDGES_HZ.map((edge) => 1 - Math.exp((-2 * Math.PI * edge) / sampleRate));
  const levels = Array.from({ length: BANDS }, () => new Float32Array(total));
  const power = new Float32Array(total);
  let low = 0;
  let mid = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    const energy = [0, 0, 0];
    const end = Math.min(samples.length, (frame + 1) * hop);
    for (let i = frame * hop; i < end; i += 1) {
      const sample = samples[i]!;
      low += coefficients[0]! * (sample - low);
      mid += coefficients[1]! * (sample - mid);
      energy[0]! += low * low;
      energy[1]! += (mid - low) ** 2;
      energy[2]! += (sample - mid) ** 2;
      power[frame]! += sample * sample;
    }
    power[frame]! /= hop;
    for (let band = 0; band < BANDS; band += 1) levels[band]![frame] = Math.sqrt(energy[band]! / hop);
  }
  const onsets = new Float32Array(total);
  const loudest = Math.sqrt(percentile(power.subarray(0, frames), 0.95));
  for (const level of levels) {
    const loud = (perBand ? percentile(level.subarray(0, frames), 0.95) : loudest) || 1;
    let previous = 0;
    for (let frame = 0; frame < total; frame += 1) {
      const value = Math.log1p((compression * level[frame]!) / loud);
      if (frame > 0) onsets[frame]! += Math.max(0, value - previous);
      previous = value;
    }
  }
  return { frameSec: hop / sampleRate, power, onsets: smooth(onsets) };
}

/** Une el ataque repartido en cuadros vecinos. */
function smooth(values: Float32Array): Float32Array {
  return values.map((value, i) => value + 0.5 * ((values[i - 1] ?? 0) + (values[i + 1] ?? 0)));
}

export function percentile(values: Float32Array, fraction: number): number {
  const sorted = values.toSorted();
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0;
}
