import Dexie from 'dexie';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WAV_HEADER_BYTES, wavHeader } from '@/core/audio/wav';
import {
  addRenderPart, createSimulation, db, deleteSimulation, listSimulations, overwriteSimulation, renameSimulation,
} from '@/core/db';
import { FinalRoundDatabase } from '@/core/db/database';
import { clearAbandonedRenders } from '@/core/render';
import { fadeGain, toPcm16 } from '@/core/render/pcm';
import { RENDER_SAMPLE_RATE, estimateBytes, renderSimulation, type RenderDeps, type RenderRequest } from '@/core/render/renderSimulation';
import { applyDurationToAll, createSetup } from '@/domain/simulation';
import { makeTrack } from '../helpers/tracks';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

const samples = (channels: Float32Array<ArrayBuffer>[], outputChannels: 1 | 2) => [
  ...new Int16Array(toPcm16({ channels, outputChannels, fadeFrames: 0 })),
];
const constant = (frames: number, value: number) => new Float32Array(frames).fill(value);

describe('PCM', () => {
  it('el fade baja siempre y termina en cero exacto', () => {
    const gains = Array.from({ length: 200 }, (_, frame) => fadeGain(frame, 200, 100));
    expect(gains.slice(0, 101).every((gain) => gain === 1)).toBe(true);
    for (let i = 101; i < 200; i += 1) expect(gains[i]!).toBeLessThan(gains[i - 1]!);
    expect(gains[199]).toBe(0);
    // Igual potencia: a mitad de camino, -3 dB.
    expect(fadeGain(50, 101, 101)).toBeCloseTo(Math.SQRT1_2, 5);
  });

  it('sin fade no toca nada, y un fade más largo que el baile se recorta', () => {
    expect(fadeGain(9, 10, 0)).toBe(1);
    expect(fadeGain(0, 10, 500)).toBe(1);
    expect(fadeGain(9, 10, 500)).toBe(0);
  });

  it('limita, intercala, duplica mono y mezcla a mono', () => {
    const left = Float32Array.from([0.5, 2, -2]);
    const right = Float32Array.from([-0.5, 0, 0]);
    expect(samples([left, right], 2)).toEqual([16384, -16383, 32767, 0, -32767, 0]);
    expect(samples([left], 2)).toEqual([16384, 16384, 32767, 32767, -32767, -32767]);
    expect(samples([left, right], 1)).toEqual([0, 32767, -32767]);
  });
});

it('escribe una cabecera WAV válida', () => {
  const view = new DataView(wavHeader({ sampleRate: 44_100, channels: 2, bitsPerSample: 16 }, 1000));
  const text = (offset: number) => String.fromCharCode(...new Uint8Array(view.buffer, offset, 4));
  expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
  expect(view.getUint32(4, true)).toBe(1036);
  expect([view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true)]).toEqual([1, 2, 44_100]);
  expect([view.getUint32(28, true), view.getUint16(32, true), view.getUint16(34, true)]).toEqual([176_400, 4, 16]);
  expect(view.getUint32(40, true)).toBe(1000);
});

describe('render', () => {
  let decoding: number;
  let maxDecoding: number;
  let closed: number;
  /** Duración real de cada archivo, en segundos. */
  let lengths: Record<string, number>;

  const deps = (overrides: Partial<RenderDeps> = {}): RenderDeps => ({
    getBlob: async (id) => (id in lengths ? new Blob([id]) : null),
    decode: async (blob, maxFrames) => {
      decoding += 1;
      maxDecoding = Math.max(maxDecoding, decoding);
      const id = await blob.text();
      decoding -= 1;
      if (id === 'roto') throw new DOMException('', 'EncodingError');
      return [constant(Math.min(maxFrames, lengths[id]! * RENDER_SAMPLE_RATE), 0.5)];
    },
    createConverter: () => ({ convert: async (request) => toPcm16(request), close: () => void (closed += 1) }),
    availableBytes: async () => null,
    ...overrides,
  });
  const request = (ids: string[], restSec: number, fadeSec = 0.1): RenderRequest => ({
    songs: ids.map((id) => ({ trackId: id, title: `Tema ${id}`, durationSec: 1, playsSec: Math.min(1, lengths[id] ?? 1) })),
    fadeSec,
    restSec,
  });
  const run = (input: RenderRequest, overrides?: Partial<RenderDeps>, signal = new AbortController().signal) =>
    renderSimulation(input, signal, undefined, deps(overrides));

  beforeEach(() => {
    decoding = 0;
    maxDecoding = 0;
    closed = 0;
    lengths = { a: 3, b: 0.5, c: 3 };
  });

  it('arma un WAV de largo exacto, con descansos mudos y canciones cortas sin relleno', async () => {
    const progress: number[] = [];
    const render = await renderSimulation(request(['a', 'b', 'c'], 0.25), new AbortController().signal, ({ done }) => progress.push(done), deps());
    const frames = [44_100, 11_025, 22_050, 11_025, 44_100];
    expect(render.timeline.segments.map(({ startFrame, endFrame }) => endFrame - startFrame)).toEqual(frames);
    expect(render.timeline.totalFrames).toBe(132_300);
    expect(render.blob.size).toBe(WAV_HEADER_BYTES + 132_300 * 4);
    expect(render.blob.type).toBe('audio/wav');

    const written = new Int16Array(await render.blob.arrayBuffer(), WAV_HEADER_BYTES);
    for (const { kind, startFrame, endFrame } of render.timeline.segments) {
      const part = written.subarray(startFrame * 2, endFrame * 2);
      if (kind === 'rest') expect(part.every((sample) => sample === 0)).toBe(true);
      else expect([part[0], part[1], part.at(-1)]).toEqual([16384, 16384, 0]);
    }
    expect(maxDecoding).toBe(1);
    expect(progress.at(-1)).toBe(1);
    expect(progress).toEqual(progress.toSorted((a, b) => a - b));
    expect(closed).toBe(1);

    expect(await db.renderParts.count()).toBe(3);
    await render.discard();
    expect(await db.renderParts.count()).toBe(0);
  });

  it('con descanso 0 no agrega silencio', async () => {
    const { timeline, blob } = await run(request(['a', 'c'], 0));
    expect(timeline.segments).toHaveLength(2);
    expect(blob.size).toBe(WAV_HEADER_BYTES + 88_200 * 4);
  });

  it('nombra la canción que falla y borra lo ya escrito', async () => {
    lengths.roto = 3;
    await expect(run(request(['a', 'roto'], 0))).rejects.toMatchObject({ failure: { kind: 'undecodable', title: 'Tema roto' } });
    await expect(run(request(['a', 'x'], 0))).rejects.toMatchObject({ failure: { kind: 'missing', title: 'Tema x' } });
    expect(await db.renderParts.count()).toBe(0);
    expect(closed).toBe(2);
  });

  it('pasa a mono si el estéreo no entra, y avisa si tampoco entra el mono', async () => {
    const input = request(['a', 'c'], 0);
    const margin = 10_000_000;
    const mono = await run(input, { availableBytes: async () => estimateBytes(input, 1) + margin });
    expect(mono.channels).toBe(1);
    expect(mono.blob.size).toBe(WAV_HEADER_BYTES + 88_200 * 2);
    await expect(run(input, { availableBytes: async () => 1000 })).rejects.toMatchObject({ failure: { kind: 'space' } });
  });

  it('si el disco se llena al escribir, reintenta en mono', async () => {
    const add = db.renderParts.add.bind(db.renderParts);
    vi.spyOn(db.renderParts, 'add').mockImplementation(((row: Parameters<typeof add>[0]) =>
      row.blob.size > 100_000 ? Promise.reject(new DOMException('', 'QuotaExceededError')) : add(row)) as never);
    const render = await run(request(['a', 'c'], 0));
    expect(render.channels).toBe(1);
    expect(await db.renderParts.count()).toBe(2);
  });

  it('cancelar corta enseguida, aunque la decodificación siga, y limpia', async () => {
    const abort = new AbortController();
    const pending = run(request(['a', 'c'], 0), {
      decode: async (blob, maxFrames) => {
        if ((await blob.text()) === 'a') return [constant(maxFrames, 0.5)];
        abort.abort();
        return new Promise(() => undefined);
      },
    }, abort.signal);
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(await db.renderParts.count()).toBe(0);
    expect(closed).toBe(1);
  });

  it('al abrir la app se borran los restos de un cierre inesperado', async () => {
    await addRenderPart({ renderId: 'viejo', index: 0, blob: new Blob(['x']) });
    await clearAbandonedRenders();
    expect(await db.renderParts.count()).toBe(0);
  });
});

describe('configuraciones guardadas', () => {
  it('crea, lista, cambia el nombre, reemplaza y elimina', async () => {
    const latin = createSetup('latin');
    const id = await createSimulation(' Final ', latin);
    expect(await listSimulations()).toMatchObject([{ id, name: 'Final', setup: latin }]);
    await renameSimulation(id, 'Semifinal');
    const edited = applyDurationToAll(latin, 60);
    await overwriteSimulation(id, edited);
    expect(await listSimulations()).toMatchObject([{ id, name: 'Semifinal', setup: edited }]);
    await deleteSimulation(id);
    expect(await listSimulations()).toEqual([]);
  });

  it('pasar de la versión 1 a la 2 conserva los datos', async () => {
    const name = 'migracion';
    const old = new Dexie(name);
    old.version(1).stores({
      tracks: 'id, danceId, fingerprint, createdAt',
      audioFiles: 'trackId',
      collections: 'id, kind, *trackIds',
      settings: 'key',
      playerState: 'key',
      simulations: 'id, createdAt',
    });
    await old.table('tracks').add(makeTrack({ id: 'a', danceId: 'samba' }));
    await old.table('audioFiles').add({ trackId: 'a', blob: new Blob(['audio']) });
    old.close();

    const current = new FinalRoundDatabase(name);
    expect(await current.tracks.where('danceId').equals('samba').count()).toBe(1);
    expect(await (await current.audioFiles.get('a'))?.blob.text()).toBe('audio');
    expect(await current.renderParts.count()).toBe(0);
    current.close();
  });
});
