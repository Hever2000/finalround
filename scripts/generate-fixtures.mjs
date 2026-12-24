// Crea tests/fixtures/tono.mp3: un tono sintético de 3 s con etiquetas ID3v2.3.
// Audio propio, sin derechos de terceros. El codificador es solo de desarrollo.
import { mkdir, writeFile } from 'node:fs/promises';
import { createMp3Encoder } from 'wasm-media-encoders';

const SAMPLE_RATE = 44100;
const SECONDS = 3;

const samples = Float32Array.from(
  { length: SAMPLE_RATE * SECONDS },
  (_, i) => 0.2 * Math.sin((2 * Math.PI * 330 * i) / SAMPLE_RATE),
);

function textFrame(id, text) {
  const body = Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
  const header = Buffer.alloc(10);
  header.write(id, 0, 'latin1');
  header.writeUInt32BE(body.length, 4);
  return Buffer.concat([header, body]);
}

function id3(tags) {
  const frames = Buffer.concat(Object.entries(tags).map(([id, text]) => textFrame(id, text)));
  const size = [21, 14, 7, 0].map((shift) => (frames.length >> shift) & 0x7f);
  return Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0, ...size]), frames]);
}

const encoder = await createMp3Encoder();
encoder.configure({ sampleRate: SAMPLE_RATE, channels: 1, bitrate: 64 });
const parts = [Buffer.from(encoder.encode([samples])), Buffer.from(encoder.finalize())];

const out = new URL('../tests/fixtures/', import.meta.url);
await mkdir(out, { recursive: true });
await writeFile(
  new URL('tono.mp3', out),
  Buffer.concat([id3({ TIT2: 'Canción de prueba', TPE1: 'Orquesta Sintética', TALB: 'Fixtures' }), ...parts]),
);
