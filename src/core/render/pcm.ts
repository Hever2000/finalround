export type ChannelCount = 1 | 2;

export interface PcmRequest {
  /** Uno o dos canales, de igual largo, en el rango -1..1. */
  channels: Float32Array<ArrayBuffer>[];
  outputChannels: ChannelCount;
  fadeFrames: number;
}

/** Curva de igual potencia: 1 al empezar el fade, 0 exacto en la última muestra. */
export function fadeGain(frame: number, totalFrames: number, fadeFrames: number): number {
  const length = Math.min(fadeFrames, totalFrames);
  const position = frame - (totalFrames - length);
  if (position < 0) return 1;
  if (position >= length - 1) return 0;
  return Math.cos((Math.PI / 2) * (position / (length - 1)));
}

/** Fade y conversión a PCM de 16 bits intercalado (little-endian, como toda plataforma actual). */
export function toPcm16({ channels, outputChannels, fadeFrames }: PcmRequest): ArrayBuffer {
  const left = channels[0]!;
  const right = channels[1] ?? left;
  const frames = left.length;
  const output = new Int16Array(frames * outputChannels);
  for (let frame = 0; frame < frames; frame += 1) {
    const gain = fadeGain(frame, frames, fadeFrames);
    if (outputChannels === 1) {
      output[frame] = quantize(((left[frame]! + right[frame]!) / 2) * gain);
    } else {
      output[frame * 2] = quantize(left[frame]! * gain);
      output[frame * 2 + 1] = quantize(right[frame]! * gain);
    }
  }
  return output.buffer;
}

/** Los MP3 decodificados pueden pasarse de ±1: sin límite, el valor daría la vuelta. */
function quantize(sample: number): number {
  return Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
}
