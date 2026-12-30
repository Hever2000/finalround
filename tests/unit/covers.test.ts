import { readFile } from 'node:fs/promises';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoverScanner, type CoverScannerDeps } from '@/core/covers/CoverScanner';
import { extractCover, readPicture } from '@/core/covers/extractCover';
import {
  addTrack, db, deleteTracks, getAudioBlob, getCovers, listPendingCovers, onCoversChanged, onTracksAdded, saveCover, startCover, type Cover,
} from '@/core/db';
import { FinalRoundDatabase } from '@/core/db/database';
import { importTracks, type ImportDeps } from '@/core/import/importTracks';
import { readTags } from '@/core/import/metadata';
import { id3Tag, retag } from '../helpers/id3';
import { makeTrack } from '../helpers/tracks';
import { makeWav } from '../helpers/wav';

const mp3 = new Uint8Array(await readFile(new URL('../fixtures/tono.mp3', import.meta.url)));
const png = new Uint8Array(await readFile(new URL('../../public/logos/jive.png', import.meta.url)));
const withCover = (data = png) => new Blob([retag(mp3, id3Tag('Con tapa', { data }))]);

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});
afterEach(() => vi.unstubAllGlobals());

const add = (id: string) => addTrack(makeTrack({ id }), new Blob([id]), null);
const cover = (text: string): Cover => ({ image: new Blob([text]), thumb: new Blob([text]) });
const textOf = async (id: string) => (await getCovers([id], 'image'))[0]?.text();

describe('extracción', () => {
  it('encuentra la imagen dentro de la etiqueta, igual a la original', async () => {
    const picture = await readPicture(withCover());
    expect(picture?.type).toBe('image/png');
    expect(new Uint8Array(await picture!.arrayBuffer())).toEqual(png);
  });

  it('sin tapa, con una tapa dañada o con un archivo roto, no hay tapa ni error', async () => {
    vi.stubGlobal('createImageBitmap', async () => {
      throw new DOMException('dañada', 'InvalidStateError');
    });
    expect(await extractCover(new Blob([mp3]))).toBeNull();
    expect(await extractCover(new Blob([makeWav(0.1)]))).toBeNull();
    expect(await extractCover(withCover(new Uint8Array([1, 2, 3])))).toBeNull();
    expect(await extractCover(new Blob([withCover().slice(0, 200)]))).toBeNull();
    expect(await extractCover(new Blob([]))).toBeNull();
  });

  it('una tapa dañada no impide importar, y la importación no espera a la tapa', async () => {
    const deps: ImportDeps = { probeDuration: async () => 3, readTags, availableBytes: async () => null, canPlay: () => true };
    const added = vi.fn();
    const stop = onTracksAdded(added);
    const file = new File([withCover(new Uint8Array([1, 2, 3]))], 'x.mp3');
    const [result] = await importTracks([file], { danceId: null, collectionId: null }, undefined, deps);
    stop();
    expect(result).toMatchObject({ status: 'imported' });
    expect(added).toHaveBeenCalledOnce();
    expect(await db.tracks.toArray()).toMatchObject([{ title: 'Con tapa' }]);
    expect(await db.covers.count()).toBe(0);
  });
});

const makeScanner = (overrides: Partial<CoverScannerDeps> = {}) =>
  new CoverScanner({
    listPending: listPendingCovers, start: startCover, getAudio: getAudioBlob, save: saveCover,
    extract: async (audio) => cover(`tapa de ${await audio.text()}`),
    pause: async () => undefined,
    ...overrides,
  });

describe('búsqueda en segundo plano', () => {
  it('revisa de a uno solo lo que falta, y recuerda los que no tienen tapa', async () => {
    for (const id of ['a', 'b', 'c']) await add(id);
    await saveCover('a', cover('previa'));
    let active = 0;
    let most = 0;
    const extract = vi.fn(async (audio: Blob) => {
      most = Math.max(most, (active += 1));
      const text = await audio.text();
      active -= 1;
      return text === 'b' ? null : cover(text);
    });
    const changed = vi.fn();
    const stop = onCoversChanged(changed);
    const scanner = makeScanner({ extract });
    await Promise.all([scanner.scan(), scanner.scan()]);
    stop();
    expect(extract).toHaveBeenCalledTimes(2);
    expect(most).toBe(1);
    expect([await textOf('a'), await textOf('b'), await textOf('c')]).toEqual(['previa', undefined, 'c']);
    expect(changed.mock.calls).toEqual([[['c']]]);
    expect(await listPendingCovers()).toEqual([]);
    await scanner.scan();
    expect(extract).toHaveBeenCalledTimes(2);
  });

  it('si se corta, sigue donde quedó; lo importado mientras tanto también entra', async () => {
    for (const id of ['a', 'b']) await add(id);
    await expect(
      makeScanner({
        save: async (id, found) => {
          if (id === 'b') throw new DOMException('lleno', 'QuotaExceededError');
          await saveCover(id, found);
        },
      }).scan(),
    ).rejects.toThrow('lleno');
    expect(await listPendingCovers()).toEqual(['b']);

    const scanner = makeScanner();
    const first = scanner.scan();
    await add('c');
    void scanner.scan();
    await first;
    expect([await textOf('b'), await textOf('c')]).toEqual(['tapa de b', 'tapa de c']);
  });

  it('una imagen que cierra la app no se reintenta para siempre', async () => {
    await add('a');
    await startCover('a');
    expect(await listPendingCovers()).toEqual(['a']);
    await startCover('a');
    expect(await listPendingCovers()).toEqual([]);
  });

  it('un tema eliminado mientras se leía su tapa no deja restos', async () => {
    await add('a');
    await makeScanner({
      extract: async () => {
        await deleteTracks(['a']);
        return cover('tarde');
      },
    }).scan();
    expect(await db.covers.count()).toBe(0);
  });
});

it('actualizar desde la versión 2 conserva temas, BPM, audio y cola, y deja las tapas pendientes', async () => {
  const name = 'actualizacion';
  // El esquema publicado, escrito a mano: si alguien cambiara las versiones viejas, esto falla.
  const old = new Dexie(name);
  old.version(1).stores({
    tracks: 'id, danceId, fingerprint, createdAt', audioFiles: 'trackId', collections: 'id, kind, *trackIds',
    settings: 'key', playerState: 'key', simulations: 'id, createdAt',
  });
  old.version(2).stores({ renderParts: '[renderId+index], renderId' });
  const track = makeTrack({ id: 'viejo', danceId: 'samba', bpm: 101.5, bpmSource: 'manual' });
  const queue = { key: 'library', queue: { items: [{ id: 'q', trackId: 'viejo' }], index: 0 }, currentTime: 12, rate: 0.9, volume: 1 };
  const folder = { id: 'f', kind: 'folder', name: 'Final', trackIds: ['viejo'], createdAt: 1, updatedAt: 1 };
  await old.table('tracks').add(track);
  await old.table('audioFiles').add({ trackId: 'viejo', blob: new Blob(['audio original'], { type: 'audio/mpeg' }) });
  await old.table('collections').add(folder);
  await old.table('playerState').add(queue);
  old.close();

  const current = new FinalRoundDatabase(name);
  expect(await current.tracks.toArray()).toEqual([track]);
  expect(await (await current.audioFiles.get('viejo'))?.blob.text()).toBe('audio original');
  expect(await current.collections.toArray()).toEqual([{ id: 'f', folderId: 'folder:f', name: 'Final', trackIds: ['viejo'], order: 0, createdAt: 1, updatedAt: 1 }]);
  expect(await current.folders.toArray()).toEqual([{ id: 'folder:f', name: 'Final', order: 0, createdAt: 1, updatedAt: 1 }]);
  expect(await current.playerState.toArray()).toEqual([queue]);
  expect(await current.covers.count()).toBe(0);
  expect(current.verno).toBe(8);
  await current.delete();
});
