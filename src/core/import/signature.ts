export type AudioFormat = 'mp3' | 'wav';

export const MIME_BY_FORMAT: Record<AudioFormat, string> = { mp3: 'audio/mpeg', wav: 'audio/wav' };

/** Bytes que se revisan en busca del primer frame MP3 tras la etiqueta ID3. */
const SCAN_BYTES = 8192;

/** Algunos programas agregan una etiqueta ID3 sin sacar la anterior. */
const MAX_TAGS = 4;

const ascii = (bytes: Uint8Array, start: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(start, start + length));

function isMp3Frame(bytes: Uint8Array, at: number): boolean {
  if (at + 3 >= bytes.length || bytes[at] !== 0xff) return false;
  const second = bytes[at + 1]!;
  const third = bytes[at + 2]!;
  const hasSync = (second & 0xe0) === 0xe0;
  const version = (second >> 3) & 0b11; // 01 está reservado
  const layer = (second >> 1) & 0b11; // 01 es Layer III; 00 es AAC (ADTS)
  const bitrate = third >> 4;
  const sampleRate = (third >> 2) & 0b11;
  return hasSync && version !== 0b01 && layer === 0b01 && bitrate !== 0 && bitrate !== 0b1111 && sampleRate !== 0b11;
}

function containsMp3Frame(bytes: Uint8Array): boolean {
  for (let at = 0; at < bytes.length - 3; at += 1) {
    if (isMp3Frame(bytes, at)) return true;
  }
  return false;
}

/** Identifica el formato por contenido; la extensión y el tipo MIME se ignoran. */
export async function detectFormat(file: Blob): Promise<AudioFormat | null> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (head.length < 12) return null;
  if (['RIFF', 'RF64'].includes(ascii(head, 0, 4)) && ascii(head, 8, 4) === 'WAVE') return 'wav';
  if (isMp3Frame(head, 0)) return 'mp3';
  if (ascii(head, 0, 3) !== 'ID3') return null;

  let audioStart = 0;
  let tag = head;
  for (let tags = 0; tags < MAX_TAGS && ascii(tag, 0, 3) === 'ID3'; tags += 1) {
    // El tamaño ID3v2 usa 7 bits por byte.
    audioStart += 10 + tag.subarray(6, 10).reduce((size, byte) => (size << 7) | (byte & 0x7f), 0);
    tag = new Uint8Array(await file.slice(audioStart, audioStart + 10).arrayBuffer());
  }
  const body = new Uint8Array(await file.slice(audioStart, audioStart + SCAN_BYTES).arrayBuffer());
  return containsMp3Frame(body) ? 'mp3' : null;
}
