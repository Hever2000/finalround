/**
 * ZIP sin comprimir: el audio ya viene comprimido. El archivo se arma con
 * referencias a los `Blob`, así que nunca hay más de un tramo en memoria.
 * Formato: https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT
 */
export interface ZipEntry {
  name: string;
  blob: Blob;
}

export interface StoredEntry {
  blob: Blob;
  crc: number;
}

/** Sin la extensión Zip64, tamaños y posiciones van en 32 bits. */
export const MAX_ZIP_BYTES = 0xffff_ffff;
const MAX_ENTRIES = 0xffff;

const LOCAL = 0x0403_4b50;
const CENTRAL = 0x0201_4b50;
const END = 0x0605_4b50;
const LOCAL_BYTES = 30;
const CENTRAL_BYTES = 46;
const END_BYTES = 22;
/** Los nombres van en UTF-8. */
const UTF8_FLAG = 0x0800;
const VERSION = 20;
/** 1 de enero de 1980: la fecha es obligatoria y ninguno la usa. */
const DOS_DATE = 0x0021;
const CHUNK = 1024 * 1024;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb8_8320 ^ (value >>> 1) : value >>> 1;
  return value;
});

/** Suma de control del ZIP, leyendo de a 1 MB. */
export async function crc32(blob: Blob): Promise<number> {
  let crc = 0xffff_ffff;
  for (let offset = 0; offset < blob.size; offset += CHUNK) {
    const bytes = new Uint8Array(await blob.slice(offset, offset + CHUNK).arrayBuffer());
    for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return ~crc >>> 0;
}

/** Los campos que comparten el encabezado de cada archivo y el índice. */
function writeCommon(view: DataView, offset: number, crc: number, size: number, nameBytes: number): void {
  view.setUint16(offset, VERSION, true);
  view.setUint16(offset + 2, UTF8_FLAG, true);
  view.setUint16(offset + 8, DOS_DATE, true);
  view.setUint32(offset + 10, crc, true);
  view.setUint32(offset + 14, size, true);
  view.setUint32(offset + 18, size, true);
  view.setUint16(offset + 22, nameBytes, true);
}

export async function createZip(entries: readonly ZipEntry[], onEntry: (done: number) => void = () => undefined): Promise<Blob> {
  if (entries.length > MAX_ENTRIES) throw new RangeError('Demasiados archivos para un ZIP');
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const index: BlobPart[] = [];
  let offset = 0;
  let indexBytes = 0;
  for (const [position, { name, blob }] of entries.entries()) {
    const nameBytes = encoder.encode(name);
    const crc = await crc32(blob);
    const local = new DataView(new ArrayBuffer(LOCAL_BYTES));
    local.setUint32(0, LOCAL, true);
    writeCommon(local, 4, crc, blob.size, nameBytes.length);
    const central = new DataView(new ArrayBuffer(CENTRAL_BYTES));
    central.setUint32(0, CENTRAL, true);
    central.setUint16(4, VERSION, true);
    writeCommon(central, 6, crc, blob.size, nameBytes.length);
    central.setUint32(42, offset, true);
    parts.push(local, nameBytes, blob);
    index.push(central, nameBytes);
    offset += LOCAL_BYTES + nameBytes.length + blob.size;
    indexBytes += CENTRAL_BYTES + nameBytes.length;
    onEntry(position + 1);
  }
  if (offset + indexBytes + END_BYTES > MAX_ZIP_BYTES) throw new RangeError('Demasiado grande para un ZIP');
  const end = new DataView(new ArrayBuffer(END_BYTES));
  end.setUint32(0, END, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, indexBytes, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...index, end], { type: 'application/zip' });
}

const viewOf = async (blob: Blob) => new DataView(await blob.arrayBuffer());

/** Solo lee el índice. `null`: no es un ZIP como los de `createZip`, o está cortado. */
export async function readZip(zip: Blob): Promise<Map<string, StoredEntry> | null> {
  if (zip.size < END_BYTES) return null;
  const endOffset = zip.size - END_BYTES;
  const end = await viewOf(zip.slice(endOffset));
  if (end.getUint32(0, true) !== END) return null;
  const indexOffset = end.getUint32(16, true);
  if (indexOffset + end.getUint32(12, true) !== endOffset) return null;

  const index = await viewOf(zip.slice(indexOffset, endOffset));
  const decoder = new TextDecoder();
  const entries = new Map<string, StoredEntry>();
  let at = 0;
  for (let left = end.getUint16(10, true); left > 0; left -= 1) {
    if (at + CENTRAL_BYTES > index.byteLength || index.getUint32(at, true) !== CENTRAL) return null;
    const method = index.getUint16(at + 10, true);
    const size = index.getUint32(at + 24, true);
    const nameBytes = index.getUint16(at + 28, true);
    const extraBytes = index.getUint16(at + 30, true) + index.getUint16(at + 32, true);
    const start = index.getUint32(at + 42, true) + LOCAL_BYTES + nameBytes;
    if (method !== 0 || start + size > indexOffset || at + CENTRAL_BYTES + nameBytes > index.byteLength) return null;
    const name = decoder.decode(new Uint8Array(index.buffer, at + CENTRAL_BYTES, nameBytes));
    entries.set(name, { blob: zip.slice(start, start + size), crc: index.getUint32(at + 16, true) });
    at += CENTRAL_BYTES + nameBytes + extraBytes;
  }
  return entries;
}
