/** WAV PCM de 16 bits con un tono de la frecuencia pedida, igual en todos los canales. */
export function makeWav(seconds: number, frequency = 440, sampleRate = 8000, channels = 1): Uint8Array<ArrayBuffer> {
  const samples = Math.floor(seconds * sampleRate);
  const dataBytes = samples * channels * 2;
  const bytes = new Uint8Array(44 + dataBytes);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples; i += 1) {
    const sample = 4000 * Math.sin((2 * Math.PI * frequency * i) / sampleRate);
    for (let channel = 0; channel < channels; channel += 1) {
      view.setInt16(44 + (i * channels + channel) * 2, sample, true);
    }
  }
  return bytes;
}

/** WAV PCM de 16 bits, mono, a partir de muestras entre -1 y 1. */
export function wavFrom(samples: Float32Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const bytes = makeWav(samples.length / sampleRate, 0, sampleRate);
  const view = new DataView(bytes.buffer);
  const count = (bytes.length - 44) / 2;
  for (let i = 0; i < count; i += 1) view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32_767), true);
  return bytes;
}
