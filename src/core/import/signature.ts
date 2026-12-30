import type { AudioFormat } from '@/domain/audioFormat';

/** Bytes que se revisan en busca del primer frame MP3 tras la etiqueta ID3. */
const SCAN_BYTES = 8192;

/** Alcanza para las primeras páginas de un OGG, una por cada pista. */
const HEAD_BYTES = 512;

/** Algunos programas agregan una etiqueta ID3 sin sacar la anterior. */
const MAX_TAGS = 4;

/** Tres bloques AAC seguidos no aparecen por casualidad. */
const AAC_FRAMES = 3;
const ADTS_HEADER_BYTES = 7;

/** Un MP4 y una foto de iPhone comparten contenedor: estas marcas son de imágenes. */
const IMAGE_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1', 'avif', 'avis', 'crx ']);

/** Cómo empieza cada contenido de un OGG. Theora es video: se reconoce para poder avisarlo. */
const OGG_CONTENTS = ['\x01vorbis', 'OpusHead', '\x7fFLAC', '\x80theora'];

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

/** Largo del bloque AAC que empieza ahí, o `null` si no es una cabecera ADTS. */
function adtsFrameLength(header: Uint8Array): number | null {
  if (header.length < ADTS_HEADER_BYTES || header[0] !== 0xff || (header[1]! & 0xf6) !== 0xf0) return null;
  const sampleRate = (header[2]! >> 2) & 0xf; // De 13 en adelante no hay frecuencia asignada
  const length = ((header[3]! & 0b11) << 11) | (header[4]! << 3) | (header[5]! >> 5);
  return sampleRate < 13 && length > ADTS_HEADER_BYTES ? length : null;
}

/** La marca de un AAC es muy corta y puede salir de cualquier dato: se sigue la cadena de bloques. */
async function isAdts(file: Blob, start: number): Promise<boolean> {
  let at = start;
  let first: Uint8Array | null = null;
  for (let frames = 0; frames < AAC_FRAMES; frames += 1) {
    if (frames > 1 && at === file.size) return true;
    const header = new Uint8Array(await file.slice(at, at + ADTS_HEADER_BYTES).arrayBuffer());
    const length = adtsFrameLength(header);
    if (length === null) return false;
    first ??= header;
    // El perfil, la frecuencia y los canales no cambian a mitad de una canción.
    if (header[2] !== first[2] || (header[3]! & 0xc0) !== (first[3]! & 0xc0)) return false;
    at += length;
  }
  return at <= file.size;
}

/** Los contenedores que se reconocen en los primeros bytes. */
function detectContainer(head: Uint8Array): AudioFormat | null {
  if (['RIFF', 'RF64'].includes(ascii(head, 0, 4)) && ascii(head, 8, 4) === 'WAVE') return 'wav';
  if (ascii(head, 4, 4) === 'ftyp') return IMAGE_BRANDS.has(ascii(head, 8, 4)) ? null : 'm4a';
  const start = ascii(head, 0, head.length);
  if (start.startsWith('OggS')) return OGG_CONTENTS.some((content) => start.includes(content)) ? 'ogg' : null;
  // WebM y Matroska son el mismo contenedor: el campo DocType (42 82) los distingue.
  if (start.startsWith('\x1a\x45\xdf\xa3')) return /\x42\x82[^w]{1,8}webm/.test(start.slice(0, 80)) ? 'webm' : null;
  return null;
}

/** Identifica el formato por contenido; la extensión y el tipo MIME se ignoran. */
export async function detectFormat(file: Blob): Promise<AudioFormat | null> {
  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  if (head.length < 12) return null;
  const container = detectContainer(head);
  if (container) return container;
  if (isMp3Frame(head, 0)) return 'mp3';

  let audioStart = 0;
  let tag = head;
  for (let tags = 0; tags < MAX_TAGS && ascii(tag, 0, 3) === 'ID3'; tags += 1) {
    // El tamaño ID3v2 usa 7 bits por byte.
    audioStart += 10 + tag.subarray(6, 10).reduce((size, byte) => (size << 7) | (byte & 0x7f), 0);
    tag = new Uint8Array(await file.slice(audioStart, audioStart + 10).arrayBuffer());
  }
  const body = new Uint8Array(await file.slice(audioStart, audioStart + SCAN_BYTES).arrayBuffer());
  // Antes que MP3: buscar un frame suelto dentro de otro audio puede encontrar uno por casualidad.
  if (ascii(body, 0, 4) === 'fLaC') return 'flac';
  if (await isAdts(file, audioStart)) return 'aac';
  return audioStart > 0 && containsMp3Frame(body) ? 'mp3' : null;
}
