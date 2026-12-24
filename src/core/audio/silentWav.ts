import { WAV_HEADER_BYTES, wavHeader } from './wav';

/** WAV PCM mudo de 50 ms (8 kHz, mono, 8 bits) como data URI. */
export function silentWav(): string {
  const samples = 400;
  const bytes = new Uint8Array(WAV_HEADER_BYTES + samples).fill(128);
  bytes.set(new Uint8Array(wavHeader({ sampleRate: 8000, channels: 1, bitsPerSample: 8 }, samples)));
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`;
}
