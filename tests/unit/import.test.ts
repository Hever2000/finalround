import { readFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCollectionInNewFolder, db } from '@/core/db';
import { importTracks, titleFromFileName, type ImportDeps } from '@/core/import/importTracks';
import { readTags } from '@/core/import/metadata';
import { detectFormat } from '@/core/import/signature';
import { isQuotaError } from '@/core/storage/storage';
import { id3Tag, retag } from '../helpers/id3';
import { makeWav } from '../helpers/wav';

const mp3 = new Uint8Array(await readFile(new URL('../fixtures/tono.mp3', import.meta.url)));
const wavFile = (name: string, frequency = 440) => new File([makeWav(0.2, frequency)], name);
const target = { danceId: null, collectionId: null };
const deps: ImportDeps = { probeDuration: async () => 3, readTags, availableBytes: async () => null, canPlay: () => true };

const titled = (title: string, name: string) => new File([retag(mp3, id3Tag(title))], name);
const danceOf = async (file: File, danceId: 'rumba' | null = null) => {
  const [result] = await importTracks([file], { danceId, collectionId: null }, undefined, deps);
  const [track] = await db.tracks.toArray();
  expect(result).toMatchObject({ status: 'imported', title: track!.title, danceId: track!.danceId });
  return track!.danceId;
};

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('firma', () => {
  it('reconoce WAV y MP3 por contenido, con y sin ID3', async () => {
    expect(await detectFormat(new Blob([makeWav(0.1)]))).toBe('wav');
    expect(await detectFormat(new Blob([mp3]))).toBe('mp3');
    const tagSize = 10 + ((mp3[8]! << 7) | mp3[9]!);
    expect(await detectFormat(new Blob([mp3.slice(tagSize)]))).toBe('mp3');
  });
  it('reconoce un MP3 con dos etiquetas ID3 seguidas, y no sigue una cadena sin fin', async () => {
    const withCover = id3Tag('Tema', { data: new Uint8Array(20_000) });
    const double = new Blob([id3Tag('Otra'), retag(mp3, withCover)]);
    expect(await detectFormat(double)).toBe('mp3');
    expect(await detectFormat(new Blob([withCover, withCover, withCover, withCover, double]))).toBeNull();
  });
  it('rechaza lo que no es audio admitido', async () => {
    const adts = new Uint8Array([0xff, 0xf1, 0x50, 0x80, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(await detectFormat(new Blob([adts]))).toBeNull();
    expect(await detectFormat(new Blob(['ID3 pero en realidad es texto plano']))).toBeNull();
    expect(await detectFormat(new Blob([]))).toBeNull();
  });
});

describe('importación', () => {
  it('lee etiquetas ID3 y usa el nombre de archivo si faltan', async () => {
    await importTracks([new File([mp3], 'x.mp3'), wavFile('Mi_tema 01.wav')], { ...target, danceId: 'rumba' }, undefined, deps);
    const tracks = await db.tracks.orderBy('createdAt').toArray();
    expect(tracks.find(({ mime }) => mime === 'audio/mpeg')).toMatchObject({
      title: 'Canción de prueba', artist: 'Orquesta Sintética', album: 'Fixtures', danceId: 'rumba',
    });
    expect(tracks.find(({ mime }) => mime === 'audio/wav')?.title).toBe('Mi tema 01');
    expect(titleFromFileName('.mp3')).toBe('.mp3');
  });

  it('un archivo fallido no frena a los demás', async () => {
    const probeDuration = vi.fn<ImportDeps['probeDuration']>().mockResolvedValue(3).mockResolvedValueOnce(null);
    const progress = vi.fn();
    const results = await importTracks(
      [new File(['hola, soy texto'], 'falso.mp3'), wavFile('roto.wav', 100), wavFile('bien.wav', 200), wavFile('copia.wav', 200)],
      target,
      progress,
      { ...deps, probeDuration },
    );
    expect(results.map((result) => (result.status === 'failed' ? result.reason : 'ok'))).toEqual([
      'unsupported', 'corrupt', 'ok', 'duplicate',
    ]);
    expect(progress).toHaveBeenCalledTimes(4);
    expect(await db.tracks.count()).toBe(1);
  });

  it('un duplicado se suma igual a la carpeta elegida', async () => {
    const collectionId = await createCollectionInNewFolder('F', 'P', []);
    await importTracks([wavFile('a.wav')], target, undefined, deps);
    await importTracks([wavFile('a.wav')], { danceId: null, collectionId }, undefined, deps);
    expect((await db.collections.get(collectionId))?.trackIds).toHaveLength(1);
  });

  describe('baile según el título', () => {
    it('lo toma del título', async () => expect(await danceOf(titled('Tango azul', 'x.mp3'))).toBe('tango'));
    it('el título pesa más que el archivo', async () => expect(await danceOf(titled('Tango azul', 'samba.mp3'))).toBe('tango'));
    it('sin nada en el título, mira el archivo', async () => expect(await danceOf(titled('Azul', '03_Samba-52bpm.mp3'))).toBe('samba'));
    it('sin etiquetas, el título es el archivo', async () => expect(await danceOf(wavFile('Vals vienés 2.wav'))).toBe('vienneseWaltz'));
    it('el baile elegido manda', async () => expect(await danceOf(titled('Tango azul', 'samba.mp3'), 'rumba')).toBe('rumba'));
    it('con dos bailes en el título no adivina', async () => expect(await danceOf(titled('Tango y rumba', 'samba.mp3'))).toBeNull());

    it('también al importar a una carpeta propia', async () => {
      const collectionId = await createCollectionInNewFolder('F', 'P', []);
      await importTracks([wavFile('Jive.wav', 200), wavFile('Tema.wav', 300)], { danceId: null, collectionId }, undefined, deps);
      const tracks = await db.tracks.toArray();
      expect(Object.fromEntries(tracks.map(({ title, danceId }) => [title, danceId]))).toEqual({ Jive: 'jive', Tema: null });
      expect((await db.collections.get(collectionId))?.trackIds).toHaveLength(2);
    });
  });

  it('informa falta de espacio antes y durante la escritura', async () => {
    const before = await importTracks([wavFile('a.wav')], target, undefined, { ...deps, availableBytes: async () => 10 });
    expect(before[0]).toMatchObject({ reason: 'quota' });
    vi.spyOn(db.audioFiles, 'add').mockImplementationOnce(() => {
      throw new DOMException('lleno', 'QuotaExceededError');
    });
    const during = await importTracks([wavFile('a.wav'), wavFile('b.wav', 300)], target, undefined, deps);
    expect(during.map((result) => result.status)).toEqual(['failed', 'imported']);
    expect(during[0]).toMatchObject({ reason: 'quota' });
    expect(isQuotaError({ name: 'AbortError', inner: { name: 'QuotaExceededError' } })).toBe(true);
  });
});
