const CHUNK = 64 * 1024;

/** Hash no criptográfico de 53 bits (cyrb53). */
function hash(bytes: Uint8Array, seed: number): number {
  let a = 0xdeadbeef ^ seed;
  let b = 0x41c6ce57 ^ seed;
  for (const byte of bytes) {
    a = Math.imul(a ^ byte, 2654435761);
    b = Math.imul(b ^ byte, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/**
 * Huella por tamaño y tres muestras (inicio, medio y final). Evita cargar en
 * memoria un WAV entero solo para detectar que ya estaba importado.
 */
export async function fingerprintOf(file: Blob): Promise<string> {
  const offsets = [0, Math.max(0, Math.floor(file.size / 2 - CHUNK / 2)), Math.max(0, file.size - CHUNK)];
  const parts = [file.size.toString(36)];
  for (const [seed, offset] of offsets.entries()) {
    const bytes = new Uint8Array(await file.slice(offset, offset + CHUNK).arrayBuffer());
    parts.push(hash(bytes, seed).toString(36));
  }
  return parts.join('-');
}
