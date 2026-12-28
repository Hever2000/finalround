import { decodeInTurn } from '../audio/decodeInTurn';

/**
 * Decodifica y devuelve solo el comienzo del tema, a `sampleRate`. El tema
 * completo queda sin referencias al salir: no puede haber dos en memoria.
 * OfflineAudioContext no existe en los workers.
 */
export function decodeStart(blob: Blob, maxFrames: number, sampleRate: number, signal: AbortSignal): Promise<Float32Array<ArrayBuffer>[]> {
  return decodeInTurn(async () => {
    // Pudo cancelarse mientras esperaba su turno: no hace esperar a las que siguen.
    signal.throwIfAborted();
    const context = new OfflineAudioContext(2, 1, sampleRate);
    const audio = await context.decodeAudioData(await blob.arrayBuffer());
    const frames = Math.min(maxFrames, audio.length);
    return Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, channel) =>
      audio.getChannelData(channel).slice(0, frames),
    );
  });
}
