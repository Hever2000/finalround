// Crea en tests/fixtures un tono sintético de 3 s en cada formato que admite la app, con
// etiquetas, y los casos que tiene que rechazar: con video y sin duración.
// Audio propio, sin derechos de terceros. Los codificadores son solo de desarrollo: MP3 y
// Vorbis en WASM; AAC, Opus y video, los del Chrome instalado.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createMp3Encoder, createOggEncoder } from 'wasm-media-encoders';
import { adts, flac, m4a, oggOpus, retagVorbis, webmOpus } from './fixtures/muxers.mjs';

const SAMPLE_RATE = 44100;
const SECONDS = 3;
const TAGS = { title: 'Canción de prueba', artist: 'Orquesta Sintética', album: 'Fixtures' };
/** Un punto blanco. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');

const tone = (sampleRate) =>
  Float32Array.from({ length: sampleRate * SECONDS }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 330 * i) / sampleRate));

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

// El codificador reutiliza su memoria: hay que copiar cada parte.
const encodeAll = (encoder) => Buffer.concat([Buffer.from(encoder.encode([tone(SAMPLE_RATE)])), Buffer.from(encoder.finalize())]);

/** Corre dentro de la página. Devuelve paquetes sueltos: el contenedor se arma acá. */
async function encodeInPage({ codec, sampleRate, bitrate, seconds }) {
  const packets = [];
  let description;
  let failure;
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      packets.push([...bytes]);
      const config = metadata?.decoderConfig?.description;
      if (config) description = [...new Uint8Array(config.buffer ?? config)];
    },
    error: (error) => (failure = error),
  });
  encoder.configure({ codec, sampleRate, numberOfChannels: 1, bitrate });
  const data = Float32Array.from({ length: sampleRate * seconds }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 330 * i) / sampleRate));
  encoder.encode(new AudioData({ format: 'f32', sampleRate, numberOfFrames: data.length, numberOfChannels: 1, timestamp: 0, data }));
  await encoder.flush();
  if (failure) throw failure;
  return { packets, description };
}

/** Un video corto con sonido, tal cual lo graba el navegador. */
async function recordInPage(mimeType) {
  const context = new AudioContext();
  const destination = context.createMediaStreamDestination();
  const oscillator = context.createOscillator();
  oscillator.connect(destination);
  oscillator.start();
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const drawing = canvas.getContext('2d');
  let frame = 0;
  const timer = setInterval(() => {
    drawing.fillStyle = `hsl(${(frame += 20)} 80% 50%)`;
    drawing.fillRect(0, 0, 64, 64);
  }, 100);
  const tracks = [...destination.stream.getTracks(), ...canvas.captureStream(10).getTracks()];
  const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType, audioBitsPerSecond: 32_000, videoBitsPerSecond: 50_000 });
  const chunks = [];
  recorder.ondataavailable = ({ data }) => chunks.push(data);
  const stopped = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start();
  await new Promise((resolve) => setTimeout(resolve, 1500));
  recorder.stop();
  await stopped;
  clearInterval(timer);
  await context.close();
  return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
}

const out = new URL('../tests/fixtures/', import.meta.url);
await mkdir(out, { recursive: true });
async function save(name, bytes) {
  await writeFile(new URL(name, out), bytes);
  console.log(`${name}: ${Math.round(bytes.length / 1024)} KB`);
}

const mp3 = await createMp3Encoder();
mp3.configure({ sampleRate: SAMPLE_RATE, channels: 1, bitrate: 64 });
await save('tono.mp3', Buffer.concat([id3({ TIT2: TAGS.title, TPE1: TAGS.artist, TALB: TAGS.album }), encodeAll(mp3)]));

const vorbis = await createOggEncoder();
vorbis.configure({ sampleRate: SAMPLE_RATE, channels: 1, vbrQuality: 0 });
await save('tono.ogg', retagVorbis(encodeAll(vorbis), TAGS));

// Sin comprimir: a 8 kHz alcanza para reconocer el tono y ocupa poco.
await save('tono.flac', flac(Int16Array.from(tone(8000), (sample) => Math.round(sample * 32_767)), 8000, TAGS));

const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  const page = await browser.newPage();
  // WebCodecs exige una página segura, y about:blank no lo es.
  await page.route('https://fixtures.test/', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('https://fixtures.test/');

  const encode = async (options) => {
    const { packets, description } = await page.evaluate(encodeInPage, { seconds: SECONDS, ...options });
    return { packets: packets.map((packet) => Buffer.from(packet)), description: Buffer.from(description) };
  };
  const aac = await encode({ codec: 'mp4a.40.2', sampleRate: SAMPLE_RATE, bitrate: 96_000 });
  const audio = { config: aac.description, sampleRate: SAMPLE_RATE, channels: 1, tags: TAGS, cover: PNG };
  await save('tono.aac', adts(aac.packets, aac.description));
  await save('tono.m4a', m4a(aac.packets, audio));
  const jpeg = Buffer.from(
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(8, 8);
      canvas.getContext('2d').fillRect(0, 0, 8, 8);
      return [...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg' })).arrayBuffer())];
    }),
  );
  await save('capitulos.m4a', m4a(aac.packets, { ...audio, picture: jpeg }));

  const opus = await encode({ codec: 'opus', sampleRate: 48_000, bitrate: 32_000 });
  await save('tono.opus', oggOpus(opus.packets, opus.description, TAGS));
  await save('tono.webm', webmOpus(opus.packets, opus.description, TAGS));
  await save('sin-duracion.webm', webmOpus(opus.packets, opus.description, TAGS, { timed: false }));

  const record = async (mimeType) => Buffer.from(await page.evaluate(recordInPage, mimeType));
  await save('video.webm', await record('video/webm;codecs=vp8,opus'));
  await save('video.mp4', await record('video/mp4;codecs=avc1.42E01E,mp4a.40.2'));
} finally {
  await browser.close();
}
