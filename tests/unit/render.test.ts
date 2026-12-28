import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WAV_HEADER_BYTES, wavHeader } from '@/core/audio/wav';
import {
  addRenderPart, createSimulation, db, deleteSimulation, listSimulations, overwriteSimulation, renameSimulation,
} from '@/core/db';
import { FinalRoundDatabase } from '@/core/db/database';
import { clearAbandonedRenders } from '@/core/render';
import { decodeStart } from '@/core/render/decode';
import { fadeGain, toPcm16 } from '@/core/render/pcm';
import { RENDER_SAMPLE_RATE, estimateBytes, renderSimulation, type RenderDeps, type RenderRequest, type RenderedSimulation } from '@/core/render/renderSimulation';
import { applyDurationToAll, createSetup, type RestSound, type SimulationSetup } from '@/domain/simulation';
import { makeTrack, marksAround } from '../helpers/tracks';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

const samples = (channels: Float32Array<ArrayBuffer>[], outputChannels: 1 | 2) => [
  ...new Int16Array(toPcm16({ channels, outputChannels, fadeFrames: 0 })),
];
const constant = (frames: number, value: number) => new Float32Array(frames).fill(value);

/** Muestras del canal izquierdo de cada descanso. */
const restsOf = async ({ blob, timeline, channels }: RenderedSimulation) => {
  const written = new Int16Array(await blob.arrayBuffer(), WAV_HEADER_BYTES);
  return timeline.segments
    .filter(({ kind }) => kind === 'rest')
    .map(({ startFrame, endFrame }) => written.subarray(startFrame * channels, endFrame * channels).filter((_, index) => index % channels === 0));
};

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
    getSound: async (id) => (id in lengths ? new Blob([id]) : null),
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
    findHighlights: async () => null,
    ...overrides,
  });
  const request = (ids: string[], restSec: number, fadeSec = 0.1): RenderRequest => ({
    songs: ids.map((id) => ({ trackId: id, title: `Tema ${id}`, durationSec: 1, playsSec: Math.min(1, lengths[id] ?? 1) })),
    fadeSec,
    restSec,
    restSound: { kind: 'silence' },
  });
  const made: RenderedSimulation[] = [];
  const run = async (input: RenderRequest, overrides?: Partial<RenderDeps>, signal = new AbortController().signal) => {
    const render = await renderSimulation(input, signal, undefined, deps(overrides));
    made.push(render);
    return render;
  };
  // Como la app: un render que no se suelta deja tomado el candado (Node 24 ya lo tiene).
  afterEach(async () => {
    await Promise.all(made.splice(0).map((render) => render.discard()));
  });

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

  /** Paso Doble de 3 s con el 2.º Highlight de 0,8 a 1 s. */
  const paso = (edit: Partial<RenderRequest['songs'][number]>): RenderRequest => {
    const base = request(['a', 'c'], 0.25, 0.5);
    return { ...base, songs: [{ ...base.songs[0]!, durationSec: 1.5, playsSec: 1.5, ...edit }, base.songs[1]!] };
  };
  const danceOf = async ({ blob, timeline }: Awaited<ReturnType<typeof run>>, dance: number) => {
    const { startFrame, endFrame } = timeline.segments.find((segment) => segment.kind === 'dance' && segment.dance === dance)!;
    return new Int16Array(await blob.arrayBuffer(), WAV_HEADER_BYTES).filter((_, i) => i % 2 === 0).subarray(startFrame, endFrame);
  };

  it('el Highlight suena entero y a pleno: el fade empieza en la muestra siguiente', async () => {
    const sound = await danceOf(await run(paso({ fadeFromSec: 1 })), 0);
    expect(sound.length).toBe(66_150);
    expect(sound.subarray(0, 44_100).every((sample) => sample === 16384)).toBe(true);
    expect(sound[44_600]).toBeLessThan(16384);
    expect(sound.at(-1)).toBe(0);
  });

  it('si queda menos canción que fade, baja más rápido pero nunca antes de tiempo', async () => {
    lengths.a = 1.2;
    const sound = await danceOf(await run(paso({ fadeFromSec: 1 })), 0);
    expect(sound.length).toBe(52_920);
    expect(sound.subarray(0, 44_100).every((sample) => sample === 16384)).toBe(true);
    expect(sound.at(-1)).toBe(0);
    lengths.a = 1;
    const exact = await danceOf(await run(paso({ fadeFromSec: 1 })), 0);
    expect(exact.every((sample) => sample === 16384)).toBe(true);
  });

  it('una canción sin analizar se resuelve al preparar, y las demás no cambian', async () => {
    lengths.a = 12;
    const findHighlights = vi.fn(async () => marksAround(2));
    const render = await run(paso({ pendingHighlight: 1 }), { findHighlights });
    expect(findHighlights.mock.calls).toEqual([['a']]);
    // Highlight hasta 1 s, más los 5 del fade.
    expect((await danceOf(render, 0)).length).toBe(6 * 44_100);
    expect((await danceOf(render, 1)).length).toBe(44_100);
  });

  it('si no se reconocen, o el análisis falla, termina como estaba pedido', async () => {
    for (const findHighlights of [async () => null, async () => Promise.reject(new Error('worker'))]) {
      const sound = await danceOf(await run(paso({ pendingHighlight: 2 }), { findHighlights }), 0);
      expect(sound.length).toBe(66_150);
      expect(sound.at(-1)).toBe(0);
    }
  });

  it('se puede cancelar mientras se analiza', async () => {
    const abort = new AbortController();
    const rendering = run(paso({ pendingHighlight: 2 }), { findHighlights: () => new Promise(() => undefined) }, abort.signal);
    setTimeout(() => abort.abort(), 0);
    await expect(rendering).rejects.toMatchObject({ name: 'AbortError' });
  });

  const withSound = (restSec: number, restSound: RestSound): RenderRequest => ({ ...request(['a', 'b', 'c'], restSec), restSound });

  it('un sonido más corto que el descanso suena una vez y sigue el silencio', async () => {
    const decode = vi.fn(deps().decode);
    const render = await run(withSound(2, { kind: 'track', trackId: 'b' }), { decode });
    const rests = await restsOf(render);
    expect(rests).toHaveLength(2);
    for (const rest of rests) {
      expect(rest.length).toBe(88_200);
      expect(rest.subarray(0, 22_050).every((sample) => sample === 16384)).toBe(true);
      expect(rest.subarray(22_050).every((sample) => sample === 0)).toBe(true);
    }
    // Tres bailes y el sonido, que se decodifica una sola vez para todos los descansos.
    expect(decode).toHaveBeenCalledTimes(4);
    expect(maxDecoding).toBe(1);
    expect(await db.renderParts.count()).toBe(4);
    expect(render.restSoundFailed).toBe(false);
    await render.discard();
    expect(await db.renderParts.count()).toBe(0);
  });

  it('uno más largo baja y termina justo con el descanso, sin cambiar el largo de la final', async () => {
    lengths.applause = 3;
    const silent = await run(request(['a', 'b', 'c'], 2));
    const render = await run(withSound(2, { kind: 'builtin', id: 'applause' }));
    expect(render.blob.size).toBe(silent.blob.size);
    expect(render.timeline).toEqual(silent.timeline);
    for (const rest of await restsOf(render)) {
      // La mitad de 16384: los aplausos van con `gain` 0.5.
      expect([rest[0], rest[44_100 - 1], rest.at(-1)]).toEqual([8192, 8192, 0]);
      // Todavía se oye cerca del final: el fade llega hasta la última muestra.
      expect(rest[88_200 - 441]!).toBeGreaterThan(0);
      expect(rest[66_150]!).toBeLessThan(8192);
    }
  });

  it('el sonido del descanso también se graba en mono', async () => {
    const input = withSound(1, { kind: 'track', trackId: 'b' });
    const render = await run(input, { availableBytes: async () => estimateBytes(input, 1) + 10_000_000 });
    expect(render.channels).toBe(1);
    for (const rest of await restsOf(render)) expect([rest[0], rest[22_049], rest[22_050]]).toEqual([16384, 16384, 0]);
  });

  it('si el sonido falta o no se puede leer, el descanso queda mudo y avisa', async () => {
    lengths.roto = 3;
    const sounds: RestSound[] = [{ kind: 'track', trackId: 'borrada' }, { kind: 'track', trackId: 'roto' }, { kind: 'builtin', id: 'applause' }];
    for (const sound of sounds) {
      const render = await run(withSound(1, sound));
      expect(render.restSoundFailed).toBe(true);
      for (const rest of await restsOf(render)) expect(rest.every((sample) => sample === 0)).toBe(true);
    }
    const offline = await run(withSound(1, { kind: 'builtin', id: 'applause' }), { getSound: () => Promise.reject(new TypeError('red')) });
    expect(offline.restSoundFailed).toBe(true);
  });

  it('cancelar mientras se lee o se decodifica el sonido es cancelar, no un sonido que falta', async () => {
    const reading = new AbortController();
    const decode = vi.fn(deps().decode);
    const getSound = async () => {
      reading.abort();
      return new Blob(['c']);
    };
    await expect(run(withSound(1, { kind: 'builtin', id: 'applause' }), { getSound, decode }, reading.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const songs = withSound(1, { kind: 'silence' }).songs.length;
    expect(decode).toHaveBeenCalledTimes(songs);

    const midway = new AbortController();
    const interrupted = vi.fn<RenderDeps['decode']>(async (...args) => {
      if (interrupted.mock.calls.length <= songs) return deps().decode(...args);
      midway.abort();
      throw new DOMException('', 'EncodingError');
    });
    await expect(run(withSound(1, { kind: 'track', trackId: 'c' }), { decode: interrupted }, midway.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(interrupted).toHaveBeenCalledTimes(songs + 1);
    expect(await db.renderParts.count()).toBe(0);
  });

  it('sin descansos no busca el sonido', async () => {
    const getSound = vi.fn(async () => null);
    const render = await run(withSound(0, { kind: 'builtin', id: 'applause' }), { getSound });
    const single = await run({ ...request(['a'], 5), restSound: { kind: 'builtin', id: 'applause' } }, { getSound });
    expect(getSound).not.toHaveBeenCalled();
    expect([render.restSoundFailed, single.restSoundFailed]).toEqual([false, false]);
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

  it('cancelada mientras se lee el archivo, no lo decodifica', async () => {
    const abort = new AbortController();
    const decode = vi.fn<RenderDeps['decode']>(async () => [constant(10, 0.5)]);
    const reads: ((blob: Blob) => void)[] = [];
    const getBlob = vi.fn(() => new Promise<Blob>((resolve) => void reads.push(resolve)));
    const pending = run(request(['a'], 0), { getBlob, decode }, abort.signal);
    await vi.waitFor(() => expect(getBlob).toHaveBeenCalled());
    abort.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    reads[0]!(new Blob(['a']));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(decode).not.toHaveBeenCalled();
  });

  it('cancelada mientras espera su turno, deja pasar a la siguiente sin decodificar', async () => {
    const turns: (() => void)[] = [];
    const decodeAudioData = vi.fn(() => new Promise((resolve) => {
      turns.push(() => resolve({ length: 1, numberOfChannels: 1, getChannelData: () => constant(1, 0.5) }));
    }));
    vi.stubGlobal('OfflineAudioContext', function OfflineAudioContext() {
      return { decodeAudioData };
    });
    try {
      const abort = new AbortController();
      const { signal } = new AbortController();
      const first = decodeStart(new Blob(['a']), 1, 1, signal);
      const second = decodeStart(new Blob(['b']), 1, 1, abort.signal);
      const third = decodeStart(new Blob(['c']), 1, 1, signal);
      abort.abort();
      await vi.waitFor(() => expect(turns).toHaveLength(1));
      turns[0]!();
      await first;
      await expect(second).rejects.toMatchObject({ name: 'AbortError' });
      await vi.waitFor(() => expect(turns).toHaveLength(2));
      turns[1]!();
      await third;
      expect(decodeAudioData).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('al abrir la app se borran los restos de un cierre inesperado', async () => {
    await addRenderPart({ renderId: 'viejo', index: 0, blob: new Blob(['x']) });
    await clearAbandonedRenders();
    expect(await db.renderParts.count()).toBe(0);
  });
});

/** Como se guardaba hasta la 0.1. */
const legacy = (setup: SimulationSetup, restSec: number) => {
  const { restSound: _, ...rest } = setup;
  return { ...rest, fadeSec: 8, restSec };
};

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

  it('la versión 4 baja una sola vez el descanso de los borradores de 30 a 10', async () => {
    const name = 'migracion-descanso';
    const old = new Dexie(name);
    old.version(3).stores({ settings: 'key', simulations: 'id, createdAt' });
    await old.table('settings').add({
      key: 'simulatorDraft',
      value: { discipline: 'standard', drafts: { latin: legacy(createSetup('latin'), 30), standard: legacy(createSetup('standard'), 45) } },
    });
    await old.table('settings').add({ key: 'app', value: { theme: 'light' } });
    await old.table('simulations').add({ id: 's', name: 'Final', setup: legacy(createSetup('latin'), 30), createdAt: 1, updatedAt: 1 });
    old.close();

    const current = new FinalRoundDatabase(name);
    const drafts = async () => ((await current.settings.get('simulatorDraft')) as { value: { discipline: string; drafts: Record<string, SimulationSetup> } }).value;
    const upgraded = await drafts();
    expect(upgraded).toEqual({
      discipline: 'standard',
      drafts: { latin: createSetup('latin'), standard: { ...createSetup('standard'), restSec: 45 } },
    });
    expect(await current.settings.get('app')).toEqual({ key: 'app', value: { theme: 'light' } });
    // La guardada con nombre conserva sus 30 segundos.
    expect((await current.simulations.get('s'))?.setup).toEqual({ ...createSetup('latin'), restSec: 30 });

    // Un 30 elegido después se respeta al volver a abrir.
    upgraded.drafts.latin!.restSec = 30;
    await current.settings.put({ key: 'simulatorDraft', value: upgraded as never });
    current.close();
    await current.open();
    expect((await drafts()).drafts.latin!.restSec).toBe(30);
    current.close();
  });
});
