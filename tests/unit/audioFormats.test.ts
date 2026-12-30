import { readFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeFile } from '@/core/bpm/analyzeFile';
import { db } from '@/core/db';
import { importTracks, type ImportDeps } from '@/core/import/importTracks';
import * as metadata from '@/core/import/metadata';
import { detectFormat } from '@/core/import/signature';
import { AUDIO_ACCEPT, AUDIO_FORMATS, formatOfMime, type AudioFormat } from '@/domain/audioFormat';
import { backupFileName } from '@/domain/backup';
import { id3Tag } from '../helpers/id3';
import { makeTrack } from '../helpers/tracks';

const fixture = async (name: string) => new Uint8Array(await readFile(new URL(`../fixtures/${name}`, import.meta.url)));
const text = (value: string) => new TextEncoder().encode(value);

const SAMPLES: [string, AudioFormat][] = [
  ['tono.mp3', 'mp3'], ['tono.m4a', 'm4a'], ['tono.aac', 'aac'], ['tono.flac', 'flac'],
  ['tono.ogg', 'ogg'], ['tono.opus', 'ogg'], ['tono.webm', 'webm'],
];

const target = { danceId: null, collectionId: null };
const deps: ImportDeps = {
  probeDuration: async () => 3, readTags: metadata.readTags, availableBytes: async () => null, canPlay: () => true,
};
const importOne = async (parts: Uint8Array<ArrayBuffer>, name: string, overrides: Partial<ImportDeps> = {}) =>
  (await importTracks([new File([parts], name)], target, undefined, { ...deps, ...overrides }))[0]!;

const analyze = async (name: string) =>
  analyzeFile(new Blob([await fixture(name)]), { min: 40, max: 200 } as never, new AbortController().signal, () => undefined);
const nameOf = (mime: string) => backupFileName(makeTrack({ title: 'Tema', mime }), new Set());

beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('firma', () => {
  it.each(SAMPLES)('reconoce %s por contenido', async (name, format) => {
    expect(await detectFormat(new Blob([await fixture(name)]))).toBe(format);
  });

  it('reconoce FLAC y AAC detrás de una etiqueta ID3, sin confundirlos con MP3', async () => {
    for (const [name, format] of [['tono.flac', 'flac'], ['tono.aac', 'aac']] as const) {
      expect(await detectFormat(new Blob([id3Tag('Tema'), await fixture(name)]))).toBe(format);
    }
  });

  it('un AAC necesita varios bloques seguidos que coincidan, o terminar justo ahí', async () => {
    const aac = await fixture('tono.aac');
    const lengthAt = (at: number) => ((aac[at + 3]! & 3) << 11) | (aac[at + 4]! << 3) | (aac[at + 5]! >> 5);
    const two = lengthAt(0) + lengthAt(lengthAt(0));
    expect(await detectFormat(new Blob([aac.slice(0, two)]))).toBe('aac');
    expect(await detectFormat(new Blob([aac.slice(0, lengthAt(0))]))).toBeNull();
    expect(await detectFormat(new Blob([aac.slice(0, two), new Uint8Array(500)]))).toBeNull();
  });

  it('rechaza lo que comparte contenedor pero no es audio admitido', async () => {
    const heic = new Uint8Array([0, 0, 0, 24, ...text('ftypheic'), 0, 0, 0, 0, ...text('mif1heic')]);
    const matroska = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x8b, 0x42, 0x82, 0x88, ...text('matroska')]);
    const speex = (await fixture('tono.opus')).slice(0, 47);
    speex.set(text('Speex   '), 28);
    for (const bytes of [heic, matroska, speex]) expect(await detectFormat(new Blob([bytes]))).toBeNull();
  });
});

describe('importación', () => {
  it.each(SAMPLES.filter(([name]) => name !== 'tono.webm'))('%s entra sin tipo de archivo y con sus etiquetas', async (name, format) => {
    const file = new File([await fixture(name)], name);
    expect(file.type).toBe('');
    const [result] = await importTracks([file], target, undefined, deps);
    expect(result).toMatchObject({ status: 'imported' });
    const [track] = await db.tracks.toArray();
    // Un AAC suelto no tiene dónde guardar etiquetas.
    expect(track).toMatchObject(
      format === 'aac' ? { title: 'tono', artist: '' } : { title: 'Canción de prueba', artist: 'Orquesta Sintética', album: 'Fixtures' },
    );
    expect(track!.mime).toBe(AUDIO_FORMATS[format].mime);
    expect((await db.audioFiles.toArray())[0]!.blob.type).toBe(track!.mime);
  });

  it('la extensión y el tipo equivocados no importan', async () => {
    const file = new File([await fixture('tono.webm')], 'Tango.mp3', { type: 'video/webm' });
    await importTracks([file], target, undefined, deps);
    expect((await db.tracks.toArray())[0]).toMatchObject({ title: 'Canción de prueba', mime: 'audio/webm' });
  });

  it('rechaza un MP4 y un WebM con video, sin guardar nada', async () => {
    expect(await importOne(await fixture('video.mp4'), 'a.mp4')).toMatchObject({ reason: 'video' });
    expect(await importOne(await fixture('video.webm'), 'a.webm')).toMatchObject({ reason: 'video' });
    // Se avisa que es un video aunque el navegador no pueda abrirlo.
    expect(await importOne(await fixture('video.mp4'), 'a.m4a', { probeDuration: async () => null })).toMatchObject({ reason: 'video' });
    expect(await db.tracks.count()).toBe(0);
  });

  it('un M4A con tapa y con imágenes de capítulos no es un video', async () => {
    expect(await importOne(await fixture('capitulos.m4a'), 'a.m4a')).toMatchObject({ status: 'imported', title: 'Canción de prueba' });
  });

  it('si las etiquetas no se pueden leer, entra con el nombre del archivo', async () => {
    const m4a = await fixture('tono.m4a');
    // Un tamaño imposible en la caja que sigue a `ftyp`.
    m4a.set([0, 0, 0, 3], (m4a[2]! << 8) | m4a[3]!);
    expect(await importOne(m4a, 'Mi_vals.m4a')).toMatchObject({ status: 'imported', title: 'Mi vals' });
  });

  it('distingue lo que este navegador no admite, lo dudoso, lo dañado y lo que no dice cuánto dura', async () => {
    const flac = await fixture('tono.flac');
    const broken = { probeDuration: async () => null };
    expect(await importOne(flac, 'a.flac', { ...broken, canPlay: () => false })).toEqual({
      fileName: 'a.flac', status: 'failed', reason: 'notInBrowser', format: 'FLAC',
    });
    expect(await importOne(flac, 'a.flac', broken)).toMatchObject({ reason: 'variant', format: 'FLAC' });
    expect(await importOne(await fixture('tono.mp3'), 'a.mp3', broken)).toMatchObject({ reason: 'corrupt' });
    expect(await importOne(await fixture('sin-duracion.webm'), 'a.webm', { probeDuration: async () => Infinity })).toMatchObject({
      reason: 'noDuration',
    });
  });
});

describe('analizador de tempo', () => {
  it('avisa que es un video o que no dice cuánto dura', async () => {
    expect(await analyze('video.mp4')).toEqual({ kind: 'problem', problem: 'video' });
    vi.stubGlobal('Audio', class {
      duration = Infinity;
      onloadedmetadata: (() => void) | null = null;
      removeAttribute() {}
      load() {
        queueMicrotask(() => this.onloadedmetadata?.());
      }
    });
    expect(await analyze('sin-duracion.webm')).toMatchObject({ problem: 'noDuration' });
    vi.unstubAllGlobals();
  });
});

describe('formatos', () => {
  it('el selector ofrece todas las extensiones y tipos', () => {
    const accepted = AUDIO_ACCEPT.split(',');
    for (const item of [
      '.mp3', '.m4a', '.mp4', '.aac', '.wav', '.flac', '.ogg', '.oga', '.opus', '.webm',
      'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/flac', 'audio/ogg',
      'audio/opus', 'audio/webm', 'video/mp4', 'video/webm',
    ]) expect(accepted).toContain(item);
    expect(new Set(accepted).size).toBe(accepted.length);
  });

  it('la copia guarda cada canción con su extensión', () => {
    for (const { mime, extension } of Object.values(AUDIO_FORMATS)) {
      // El manifiesto de la copia solo acepta tipos de audio.
      expect(mime).toMatch(/^audio\//);
      expect(nameOf(mime)).toBe(`Tema.${extension}`);
    }
    expect(nameOf('audio/x-futuro')).toBe('Tema.audio');
    expect(formatOfMime('audio/x-futuro')).toBeNull();
  });
});
