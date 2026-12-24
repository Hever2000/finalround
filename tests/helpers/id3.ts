const latin = (text: string) => [...text].map((char) => char.charCodeAt(0));

/** Etiqueta ID3v2.3 con título y, si se pasa, una tapa (APIC). Sirve para armar casos sanos y rotos. */
export function id3Tag(title: string, picture?: { data: Uint8Array; mime?: string }): Uint8Array<ArrayBuffer> {
  const frame = (id: string, body: number[]) => {
    const size = [24, 16, 8, 0].map((shift) => (body.length >> shift) & 0xff);
    return [...latin(id), ...size, 0, 0, ...body];
  };
  const frames = frame('TIT2', [0, ...latin(title)]);
  // 3 es "tapa frontal".
  if (picture) frames.push(...frame('APIC', [0, ...latin(picture.mime ?? 'image/png'), 0, 3, 0, ...picture.data]));
  const size = [21, 14, 7, 0].map((shift) => (frames.length >> shift) & 0x7f);
  return new Uint8Array([...latin('ID3'), 3, 0, 0, ...size, ...frames]);
}

/** El mismo MP3 con otra etiqueta. */
export function retag(mp3: Uint8Array, tag: Uint8Array): Uint8Array<ArrayBuffer> {
  const start = 10 + mp3.subarray(6, 10).reduce((size, byte) => (size << 7) | byte, 0);
  const audio = mp3.subarray(start);
  const result = new Uint8Array(tag.length + audio.length);
  result.set(tag);
  result.set(audio, tag.length);
  return result;
}
