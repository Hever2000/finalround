import { decodeInTurn } from '../decodeInTurn';

export type Pcm = Int16Array<ArrayBuffer>[];

/** Un segundo largo por vez, para no trabar la pantalla mientras convierte. */
const CHUNK = 262_144;

/**
 * Decodifica a la frecuencia del contexto y guarda en 16 bits: la mitad de
 * memoria que los `float` del navegador, que se liberan al salir.
 */
export function decodePcm(blob: Blob, sampleRate: number, cancelled: () => boolean): Promise<Pcm | null> {
  return decodeInTurn(() => decode(blob, sampleRate, cancelled));
}

async function decode(blob: Blob, sampleRate: number, cancelled: () => boolean): Promise<Pcm | null> {
  // Pudo cambiar el tema mientras esperaba su turno.
  if (cancelled()) return null;
  // Fuera del contexto en vivo: así decodifica aunque esté suspendido.
  const audio = await new OfflineAudioContext(2, 1, sampleRate).decodeAudioData(await blob.arrayBuffer());
  const pcm: Pcm = [];
  for (let channel = 0; channel < Math.min(2, audio.numberOfChannels); channel += 1) {
    const samples = audio.getChannelData(channel);
    const output = new Int16Array(samples.length);
    for (let start = 0; start < samples.length; start += CHUNK) {
      if (cancelled()) return null;
      const end = Math.min(samples.length, start + CHUNK);
      for (let i = start; i < end; i += 1) output[i] = Math.max(-1, Math.min(1, samples[i]!)) * 32_767;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    pcm.push(output);
  }
  return pcm;
}
