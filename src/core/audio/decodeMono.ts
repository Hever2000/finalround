import { decodeInTurn } from './decodeInTurn';

/** Alcanza para analizar ritmo y energía, y ocupa la mitad que el original. */
export const ANALYSIS_RATE = 22_050;

/** La canción entera en un solo canal, para analizarla. */
export function decodeMono(blob: Blob, signal?: AbortSignal): Promise<Float32Array<ArrayBuffer>> {
  return decodeInTurn(async () => {
    signal?.throwIfAborted();
    const audio = await new OfflineAudioContext(1, 1, ANALYSIS_RATE).decodeAudioData(await blob.arrayBuffer());
    const mono = audio.getChannelData(0).slice();
    for (let channel = 1; channel < audio.numberOfChannels; channel += 1) {
      const samples = audio.getChannelData(channel);
      for (let i = 0; i < mono.length; i += 1) mono[i]! += samples[i]!;
    }
    // Dividir por la cantidad de canales no cambia el tempo, pero mantiene el rango.
    if (audio.numberOfChannels > 1) for (let i = 0; i < mono.length; i += 1) mono[i]! /= audio.numberOfChannels;
    return mono;
  });
}
