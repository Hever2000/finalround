import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { FinalRoundDatabase } from '@/core/db/database';
import type { LegacyCollection } from '@/domain/collection';
import { MIGRATED_FOLDER_ID, playlistsOf, upgradeCollections } from '@/domain/folder';
import { makeTrack } from '../helpers/tracks';

const legacy = (id: string, kind: LegacyCollection['kind'], name: string, trackIds: string[] = []): LegacyCollection => ({
  id, kind, name, trackIds, createdAt: 5, updatedAt: 6,
});

it('cada lista suelta queda en una carpeta, con su id, sus canciones y el orden en que se veía', () => {
  const old = [legacy('1', 'playlist', 'Ronda 10'), legacy('2', 'folder', 'Tango', ['a', 'b']), legacy('3', 'playlist', 'ronda 2', ['b']), legacy('4', 'folder', 'Coreo')];
  const { folders, collections } = upgradeCollections(old);
  expect(folders.map(({ id, name, order }) => [id, name, order])).toEqual([['folder:4', 'Coreo', 0], ['folder:2', 'Tango', 1], [MIGRATED_FOLDER_ID, '', 2]]);
  expect(playlistsOf(collections, 'folder:2')).toEqual([{ id: '2', folderId: 'folder:2', name: 'Tango', trackIds: ['a', 'b'], order: 0, createdAt: 5, updatedAt: 6 }]);
  expect(playlistsOf(collections, MIGRATED_FOLDER_ID).map(({ id }) => id)).toEqual(['3', '1']);
  expect(collections).toHaveLength(old.length);
});

it('sin listas no aparece ninguna carpeta', () => {
  expect(upgradeCollections([])).toEqual({ folders: [], collections: [] });
});

it('actualizar desde la versión 7 pone las listas en carpetas y no toca canciones, historial ni cola', async () => {
  const name = 'actualizacion-carpetas';
  // El esquema publicado en la 0.6.0.
  const old = new Dexie(name);
  old.version(7).stores({
    tracks: 'id, danceId, fingerprint, createdAt', audioFiles: 'trackId', collections: 'id, kind, *trackIds', settings: 'key',
    playerState: 'key', simulations: 'id, createdAt', renderParts: '[renderId+index], renderId', covers: 'trackId, tries',
    routines: 'id, createdAt', workouts: 'id, startedAt',
  });
  const track = makeTrack({ id: 'a', danceId: 'samba' });
  const workout = {
    id: 'w', startedAt: 5, day: '2026-12-20', source: 'library', totalSec: 60, dances: { samba: 60 },
    songs: { a: { title: 'Samba', plays: 2 } }, finals: 0, routineName: null, completed: false,
  };
  const queue = { key: 'library', queue: { items: [{ id: 'q', trackId: 'a' }], index: 0 }, currentTime: 12, rate: 0.9, volume: 1 };
  await old.table('tracks').add(track);
  await old.table('collections').bulkAdd([legacy('f', 'folder', 'Tango', ['a']), legacy('p', 'playlist', 'Ronda', ['a'])]);
  await old.table('workouts').add(workout);
  await old.table('playerState').add(queue);
  old.close();

  const current = new FinalRoundDatabase(name);
  expect((await current.folders.toArray()).map(({ id, name: folder }) => [id, folder])).toEqual([['folder:f', 'Tango'], [MIGRATED_FOLDER_ID, '']]);
  expect(await current.collections.where('folderId').equals(MIGRATED_FOLDER_ID).toArray()).toMatchObject([{ id: 'p', name: 'Ronda', trackIds: ['a'] }]);
  expect(await current.collections.toArray()).not.toContainEqual(expect.objectContaining({ kind: expect.anything() }));
  expect(await current.workouts.toArray()).toEqual([{ ...workout, folders: {} }]);
  expect(await current.tracks.toArray()).toEqual([track]);
  expect(await current.playerState.toArray()).toEqual([queue]);
  current.close();
  // Abrir de nuevo no convierte otra vez ni duplica.
  const again = new FinalRoundDatabase(name);
  expect([await again.folders.count(), await again.collections.count()]).toEqual([2, 2]);
  await again.delete();
});
