import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addToCollection, addTrack, createCollection, createCollectionInNewFolder, createFolder, db, deleteCollection, deleteFolder, deleteTracks,
  editCollection, getAudioBlob, getCovers, getTrack, listFolders, listPlaylistCovers, listTracksByDance, loadPlayerState, loadSettings, loadSimulationDrafts, onTracksDeleted, onTracksEdited, organizeByTitle, removeFromCollection, renameFolder,
  moveCollection, moveCollectionToNewFolder, reorderCollection, reorderCollections, reorderFolders, saveCover, savePlayerState, saveSettings, saveSimulationDrafts, setCollectionSort, setDanceOf, setTrackBpm, updateTrack,
} from '@/core/db';
import { playlistsOf } from '@/domain/folder';
import { EMPTY_QUEUE } from '@/domain/queue';
import { createDrafts } from '@/domain/simulation';
import { makeTrack } from '../helpers/tracks';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

const add = (id: string, collectionId: string | null = null, danceId: 'samba' | null = null) =>
  addTrack(makeTrack({ id, danceId }), new Blob([id], { type: 'audio/wav' }), collectionId);

describe('temas', () => {
  it('guarda el audio aparte de los metadatos', async () => {
    await add('a');
    expect(await getTrack('a')).not.toHaveProperty('blob');
    expect(await (await getAudioBlob('a'))?.text()).toBe('a');
  });

  it('una carpeta propia no asigna baile: la selección por baile la excluye', async () => {
    const folder = await createCollectionInNewFolder('Show', 'Lista', []);
    await add('a', folder);
    await add('b', folder, 'samba');
    expect((await listTracksByDance('samba')).map(({ id }) => id)).toEqual(['b']);
    await updateTrack('a', { danceId: 'samba' });
    expect(await listTracksByDance('samba')).toHaveLength(2);
  });

  it('eliminar borra audio y referencias, y avisa', async () => {
    const list = await createCollectionInNewFolder('F', 'Lista', []);
    await add('a', list);
    await add('b', list);
    const listener = vi.fn();
    const stop = onTracksDeleted(listener);
    await deleteTracks(['a']);
    stop();
    expect(await getAudioBlob('a')).toBeNull();
    expect((await db.collections.get(list))?.trackIds).toEqual(['b']);
    expect(listener).toHaveBeenCalledWith(['a']);
  });

  it('eliminar borra también la tapa, y una tapa que llega tarde no la revive', async () => {
    await add('a');
    const image = new Blob(['tapa']);
    await saveCover('a', { image, thumb: image });
    expect(await (await getCovers(['a'], 'thumb'))[0]?.text()).toBe('tapa');
    await deleteTracks(['a']);
    expect(await db.covers.count()).toBe(0);
    await saveCover('a', { image, thumb: image });
    expect(await db.covers.count()).toBe(0);
  });

  it('si falla el alta, no queda audio huérfano', async () => {
    await add('a');
    await expect(add('a')).rejects.toThrow();
    await db.audioFiles.delete('a');
    await expect(add('a')).rejects.toThrow();
    expect(await db.audioFiles.count()).toBe(0);
  });
});

it('cambia el baile de varios temas a la vez y avisa; guarda el BPM con su origen', async () => {
  for (const id of ['a', 'b', 'c']) await add(id);
  const listener = vi.fn();
  const stop = onTracksEdited(listener);
  await setDanceOf(['a', 'c'], 'samba');
  await updateTrack('b', { title: 'Otro' });
  stop();
  expect((await listTracksByDance('samba')).map(({ id }) => id)).toEqual(['a', 'c']);
  expect(listener.mock.calls).toEqual([[['a', 'c']], [['b']]]);
  await setTrackBpm('a', 101.5, 'manual');
  expect(await getTrack('a')).toMatchObject({ bpm: 101.5, bpmSource: 'manual', danceId: 'samba' });
});

it('organiza por título solo lo que está sin clasificar, e informa', async () => {
  const folder = await createCollectionInNewFolder('F', 'Lista', []);
  const blob = new Blob(['x']);
  const addTitled = (id: string, title: string, danceId: 'rumba' | null = null, collectionId: string | null = null) =>
    addTrack(makeTrack({ id, title, danceId }), blob, collectionId);
  await addTitled('a', 'Samba 1');
  await addTitled('b', 'Tango 1');
  await addTitled('c', 'Sin pista');
  await addTitled('d', 'Samba 2', 'rumba');
  await addTitled('e', 'Samba 3', null, folder);
  const listener = vi.fn();
  const stop = onTracksEdited(listener);
  expect(await organizeByTitle()).toEqual({ moved: 2, left: 1 });
  stop();
  expect(listener).toHaveBeenCalledWith(['a', 'b']);
  const dances = (await db.tracks.orderBy('id').toArray()).map(({ danceId }) => danceId);
  expect(dances).toEqual(['samba', 'tango', null, 'rumba', null]);
  expect(await organizeByTitle()).toEqual({ moved: 0, left: 1 });
});

describe('colecciones', () => {
  it('agrega sin repetir, ordena, quita y cambia el nombre', async () => {
    const id = await createCollectionInNewFolder('F', '  Final  ', []);
    await addToCollection(id, ['a', 'b']);
    await addToCollection(id, ['b', 'c']);
    await setCollectionSort(id, 'manual');
    await reorderCollection(id, 2, 0);
    await removeFromCollection(id, 'a');
    await editCollection(id, { name: 'Semifinal' });
    expect(await db.collections.get(id)).toMatchObject({ name: 'Semifinal', trackIds: ['c', 'b'] });
  });

  it('mover una canción parte de lo que se ve, por fecha, y deja la playlist con su orden', async () => {
    const id = await createCollectionInNewFolder('F', 'X', []);
    for (const [index, trackId] of ['a', 'b', 'c'].entries()) await addTrack(makeTrack({ id: trackId, createdAt: index }), new Blob(['x']), id);
    // Se ve c, b, a: la primera pasa al final.
    await reorderCollection(id, 0, 2);
    expect(await db.collections.get(id)).toMatchObject({ sort: 'manual', trackIds: ['b', 'a', 'c'] });
    await reorderCollection(id, 0, 1);
    expect(await db.collections.get(id)).toMatchObject({ sort: 'manual', trackIds: ['a', 'b', 'c'] });
  });

  it('pasar a fecha no borra el orden propio', async () => {
    const id = await createCollectionInNewFolder('F', 'X', ['b', 'c', 'a']);
    await setCollectionSort(id, 'manual');
    await setCollectionSort(id, 'date');
    const stored = await db.collections.get(id);
    expect(stored).not.toHaveProperty('sort');
    expect(stored!.trackIds).toEqual(['b', 'c', 'a']);
  });

  it('eliminarla no elimina sus temas', async () => {
    const id = await createCollectionInNewFolder('F', 'X', []);
    await add('a', id);
    await deleteCollection(id);
    expect(await getTrack('a')).toBeDefined();
    expect(await getAudioBlob('a')).not.toBeNull();
  });
});

const names = async () => (await listFolders()).map(({ name }) => name);
const playlists = async (folderId: string) => playlistsOf(await db.collections.toArray(), folderId).map(({ name }) => name);

describe('carpetas propias', () => {
  const image = new Blob(['portada'], { type: 'image/jpeg' });

  it('se crean al final, se renombran y se ordenan; una borrada en el medio no repite el lugar', async () => {
    const tango = await createFolder(' Tango ');
    const salsa = await createFolder('Salsa');
    await createFolder('Bachata');
    expect(await names()).toEqual(['Tango', 'Salsa', 'Bachata']);
    await deleteFolder(salsa);
    await createFolder('Hip-Hop');
    await renameFolder(tango, 'Tango salón');
    expect(await names()).toEqual(['Tango salón', 'Bachata', 'Hip-Hop']);
    await reorderFolders(2, 0);
    expect(await names()).toEqual(['Hip-Hop', 'Tango salón', 'Bachata']);
  });

  it('no hay playlists sin carpeta: ni al crearla ni al moverla', async () => {
    await expect(createCollection('no existe', 'X')).rejects.toThrow();
    const folder = await createFolder('Tango');
    const id = await createCollection(folder, 'X');
    await expect(moveCollection(id, 'no existe')).rejects.toThrow();
    expect(await db.collections.toArray()).toMatchObject([{ id, folderId: folder }]);
  });

  it('si la playlist no se puede crear, tampoco queda su carpeta nueva', async () => {
    vi.spyOn(db.collections, 'add').mockRejectedValueOnce(new Error('sin lugar'));
    await expect(createCollectionInNewFolder('Tango', 'X', [])).rejects.toThrow();
    vi.restoreAllMocks();
    expect(await db.folders.count()).toBe(0);
  });

  it('las playlists se ordenan en su carpeta y, al moverlas, van al final de la otra', async () => {
    const [a, b] = [await createFolder('A'), await createFolder('B')];
    const first = await createCollection(a, 'uno');
    await createCollection(a, 'dos');
    await createCollection(b, 'tres');
    await reorderCollections(a, 1, 0);
    expect(await playlists(a)).toEqual(['dos', 'uno']);
    expect(await playlists(b)).toEqual(['tres']);
    await moveCollection(first, b);
    expect([await playlists(a), await playlists(b)]).toEqual([['dos'], ['tres', 'uno']]);
    await moveCollectionToNewFolder(first, 'C');
    expect(await names()).toEqual(['A', 'B', 'C']);
    expect((await db.collections.get(first))?.folderId).toBe((await listFolders())[2]!.id);
  });

  it('la portada se cambia, se conserva al cambiar solo el nombre y se quita', async () => {
    const id = await createCollectionInNewFolder('F', 'P', []);
    await editCollection(id, { name: 'P', image });
    await editCollection(id, { name: 'Q' });
    expect(await (await listPlaylistCovers())[0]!.image.text()).toBe('portada');
    await editCollection(id, { name: 'Q', image: null });
    expect(await listPlaylistCovers()).toEqual([]);
    await editCollection('borrada', { name: 'Z', image });
    expect(await listPlaylistCovers()).toEqual([]);
  });

  it('eliminar una carpeta borra sus playlists, portadas y lugar en Inicio, y ningún tema ni otra carpeta', async () => {
    const id = await createCollectionInNewFolder('F', 'P', []);
    const other = await createCollectionInNewFolder('G', 'Q', ['a']);
    await add('a', id);
    for (const playlist of [id, other]) await editCollection(playlist, { name: 'P', image });
    await db.settings.put({ key: 'homeLayout', value: ['dance:samba', `playlist:${id}`, `playlist:${other}`] });
    await deleteFolder((await listFolders())[0]!.id);
    expect(await names()).toEqual(['G']);
    expect((await db.collections.toArray()).map((row) => row.id)).toEqual([other]);
    expect((await listPlaylistCovers()).map(({ playlistId }) => playlistId)).toEqual([other]);
    expect((await db.settings.get('homeLayout'))?.value).toEqual(['dance:samba', `playlist:${other}`]);
    expect(await getAudioBlob('a')).not.toBeNull();
  });

  it('si falla a mitad de camino, la carpeta queda entera', async () => {
    const id = await createCollectionInNewFolder('F', 'P', ['a']);
    vi.spyOn(db.folders, 'delete').mockRejectedValueOnce(new Error('fallo'));
    await expect(deleteFolder((await listFolders())[0]!.id)).rejects.toThrow();
    vi.restoreAllMocks();
    expect(await db.collections.get(id)).toBeDefined();
  });
});

it('persiste preferencias y estado del reproductor', async () => {
  expect(await loadSettings()).toEqual({ language: 'auto', theme: 'dark' });
  await saveSettings({ language: 'ru', theme: 'light' });
  expect(await loadSettings()).toEqual({ language: 'ru', theme: 'light' });
  expect(await loadPlayerState()).toBeNull();
  await savePlayerState({ queue: EMPTY_QUEUE, currentTime: 3, rate: 1.1, volume: 1 });
  expect(await loadPlayerState()).toMatchObject({ currentTime: 3, rate: 1.1 });
});

it('el borrador del simulador convive con las preferencias', async () => {
  expect(await loadSimulationDrafts()).toBeNull();
  await saveSettings({ language: 'en', theme: 'dark' });
  await saveSimulationDrafts({ ...createDrafts(), discipline: 'standard' });
  expect((await loadSimulationDrafts())?.discipline).toBe('standard');
  expect(await loadSettings()).toEqual({ language: 'en', theme: 'dark' });
});

const at = (currentTime: number) => ({ queue: EMPTY_QUEUE, currentTime, rate: 1, volume: 1 });

describe('guardado automático interrumpido', () => {
  const copies = new Map<string, string>();
  const storage = {
    getItem: (key: string) => copies.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => void copies.set(key, value)),
    removeItem: (key: string) => void copies.delete(key),
  };

  beforeEach(() => {
    copies.clear();
    vi.stubGlobal('localStorage', storage);
    return () => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    };
  });

  it('recupera lo último aunque la base no haya llegado a guardarlo, y solo mientras hace falta', async () => {
    await savePlayerState(at(1));
    expect(copies.size).toBe(0);
    vi.spyOn(db.playerState, 'put').mockRejectedValueOnce(new Error('página cerrada'));
    await expect(savePlayerState(at(2))).rejects.toThrow();
    expect(await loadPlayerState()).toMatchObject({ currentTime: 2 });
    await savePlayerState(at(3));
    expect(copies.size).toBe(0);
    expect(await loadPlayerState()).toMatchObject({ currentTime: 3 });
  });

  it('al completarse un guardado viejo no se pierde la copia del que sigue en curso, aunque sean iguales', async () => {
    const first = savePlayerState(at(1));
    vi.spyOn(db.playerState, 'put').mockReturnValueOnce(new Promise(() => undefined) as never);
    void savePlayerState(at(1));
    await first;
    expect(copies.size).toBe(1);
  });

  it('sin lugar para la copia, no queda una más vieja que lo guardado', async () => {
    vi.spyOn(db.playerState, 'put').mockRejectedValueOnce(new Error('página cerrada'));
    await expect(savePlayerState(at(1))).rejects.toThrow();
    storage.setItem.mockImplementationOnce(() => {
      throw new Error('QuotaExceededError');
    });
    await savePlayerState(at(2));
    expect(await loadPlayerState()).toMatchObject({ currentTime: 2 });
  });
});
