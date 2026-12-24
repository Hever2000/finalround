const FRAME_RATE = 100;
/** Filtros de un polo: separan graves, medios y agudos para que un golpe en una banda no tape a otra. */
const BAND_EDGES_HZ = [200, 1500];
/** Promedio móvil que se resta para que un volumen que crece no parezca un pulso. */
const TREND_FRAMES = 40;
const LAGS_IN_BEATS = [1, 2, 3, 4];

/** Aumentos de energía por banda, 100 por segundo, sin la tendencia. */
export function onsetEnvelope(samples: Float32Array, sampleRate: number): Float32Array {
  const hop = Math.round(sampleRate / FRAME_RATE);
  const frames = Math.floor(samples.length / hop);
  const coefficients = BAND_EDGES_HZ.map((edge) => 1 - Math.exp((-2 * Math.PI * edge) / sampleRate));
  const envelope = new Float32Array(frames);
  const previous = [0, 0, 0];
  let low = 0;
  let mid = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    const energy = [0, 0, 0];
    for (let i = frame * hop; i < (frame + 1) * hop; i += 1) {
      const sample = samples[i]!;
      low += coefficients[0]! * (sample - low);
      mid += coefficients[1]! * (sample - mid);
      energy[0]! += low * low;
      energy[1]! += (mid - low) ** 2;
      energy[2]! += (sample - mid) ** 2;
    }
    for (let band = 0; band < 3; band += 1) {
      const level = Math.log1p(1000 * Math.sqrt(energy[band]! / hop));
      if (frame > 0) envelope[frame]! += Math.max(0, level - previous[band]!);
      previous[band] = level;
    }
  }
  return withoutTrend(envelope);
}

function withoutTrend(values: Float32Array): Float32Array {
  const sums = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i += 1) sums[i + 1] = sums[i]! + values[i]!;
  return values.map((value, i) => {
    const from = Math.max(0, i - TREND_FRAMES);
    const to = Math.min(values.length, i + TREND_FRAMES + 1);
    return value - (sums[to]! - sums[from]!) / (to - from);
  });
}

/**
 * Cuánto se repite la música a la distancia de un pulso: autocorrelación
 * normalizada de los ataques, promediada a 1, 2, 3 y 4 pulsos.
 */
export function pulseStrength(samples: Float32Array, sampleRate: number, bpm: number): number {
  const envelope = onsetEnvelope(samples, sampleRate);
  const energy = envelope.reduce((sum, value) => sum + value * value, 0);
  if (energy === 0) return 0;
  const correlationAt = (lag: number) => {
    let sum = 0;
    for (let i = lag; i < envelope.length; i += 1) sum += envelope[i]! * envelope[i - lag]!;
    return (sum / energy) * (envelope.length / (envelope.length - lag));
  };
  const beatFrames = (60 / bpm) * FRAME_RATE;
  const lags = LAGS_IN_BEATS.map((beats) => beats * beatFrames).filter((lag) => lag < envelope.length / 2);
  if (lags.length === 0) return 0;
  // El pulso rara vez cae justo en un cuadro, y un músico no es un reloj.
  const peaks = lags.map((lag) => Math.max(...[-2, -1, 0, 1, 2].map((offset) => correlationAt(Math.round(lag) + offset))));
  return Math.max(0, Math.min(1, peaks.reduce((sum, value) => sum + value, 0) / peaks.length));
}
