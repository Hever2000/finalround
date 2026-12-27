import { beforeEach, expect, it } from 'vitest';
import { createCollectionInNewFolder, db, deleteCollection, deleteFolder, editHomeLayout, loadHomeLayout, readLibrary, resetHomeLayout } from '@/core/db';
import { danceItem, defaultLayout, hideItem, moveItem, playlistItem, readLayout, showItem, type HomeLayout } from '@/domain/home';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

const INITIAL = defaultLayout(false);
const samba = danceItem('samba');
const jive = danceItem('jive');
/** Lo que pudo dejar un error u otra versión. */
const saveRaw = (value: unknown) => db.settings.put({ key: 'homeLayout', value: value as HomeLayout });

it('el orden inicial es el que se ve: alternado en el teléfono, por disciplina en pantallas anchas', () => {
  expect(INITIAL.slice(0, 4)).toEqual(['dance:samba', 'dance:slowWaltz', 'dance:chaChaCha', 'dance:tango']);
  expect(defaultLayout(true).slice(0, 6)).toEqual(['dance:samba', 'dance:chaChaCha', 'dance:rumba', 'dance:pasoDoble', 'dance:jive', 'dance:slowWaltz']);
  expect(INITIAL.toSorted()).toEqual(defaultLayout(true).toSorted());
  expect(new Set(INITIAL).size).toBe(10);
});

it('mover es por elemento: vale aunque la lista haya cambiado, y no hace nada si alguno ya no está', () => {
  const layout: HomeLayout = [samba, jive, 'playlist:a'];
  expect(moveItem(layout, 'playlist:a', samba)).toEqual(['playlist:a', samba, jive]);
  expect(moveItem(layout, samba, 'playlist:a')).toEqual([jive, 'playlist:a', samba]);
  expect(moveItem(layout, 'playlist:z', samba)).toEqual(layout);
  expect(moveItem(layout, samba, 'playlist:z')).toEqual(layout);
  expect(showItem(layout, samba)).toEqual(layout);
});

it('lee lo guardado sin lo desconocido, lo repetido ni lo que ya no existe', () => {
  expect(readLayout(undefined, [])).toBeNull();
  expect(readLayout('roto', [])).toBeNull();
  expect(readLayout([], [])).toEqual([]);
  expect(readLayout([samba, 'dance:tarantela', null, 3, {}, 'playlist:', 'otra:x', 'playlist:a', samba, 'playlist:b'], ['a'])).toEqual([samba, 'playlist:a']);
});

it('el primer cambio parte de los diez bailes, y volver al principio es no tener nada guardado', async () => {
  const id = await createCollectionInNewFolder('Salsa', 'Casino', []);
  expect(await loadHomeLayout()).toBeNull();
  await editHomeLayout(INITIAL, (layout) => showItem(layout, playlistItem(id)));
  expect(await loadHomeLayout()).toEqual([...INITIAL, playlistItem(id)]);
  await editHomeLayout(INITIAL, (layout) => hideItem(layout, playlistItem(id)));
  expect(await db.settings.get('homeLayout')).toBeUndefined();
  await editHomeLayout(INITIAL, () => []);
  expect(await loadHomeLayout()).toEqual([]);
  await resetHomeLayout();
  expect(await loadHomeLayout()).toBeNull();
});

it('varios cambios seguidos no se pisan', async () => {
  await Promise.all(INITIAL.slice(0, 6).map((item) => editHomeLayout(INITIAL, (layout) => hideItem(layout, item))));
  expect(await loadHomeLayout()).toEqual(INITIAL.slice(6));
});

it('una playlist borrada deja su lugar, y no vuelve con un cambio que llega tarde', async () => {
  const id = await createCollectionInNewFolder('Salsa', 'Casino', []);
  const other = await createCollectionInNewFolder('Tango', 'Clásicos', []);
  await editHomeLayout(INITIAL, () => [playlistItem(id), jive, playlistItem(other), samba]);
  await deleteCollection(id);
  await editHomeLayout(INITIAL, (layout) => showItem(layout, playlistItem(id)));
  expect(await loadHomeLayout()).toEqual([jive, playlistItem(other), samba]);
  await deleteFolder((await db.collections.get(other))!.folderId);
  expect(await loadHomeLayout()).toEqual([jive, samba]);
});

it('algo guardado que no se puede leer no traba borrar playlists, editar ni hacer una copia', async () => {
  const id = await createCollectionInNewFolder('Salsa', 'Casino', []);
  await saveRaw({ roto: true });
  expect(await loadHomeLayout()).toBeNull();
  expect((await readLibrary()).homeLayout).toBeNull();
  await deleteCollection(id);
  await saveRaw([samba, 'dance:tarantela', 7]);
  expect((await readLibrary()).homeLayout).toEqual([samba]);
  await editHomeLayout(INITIAL, (layout) => showItem(layout, jive));
  expect((await db.settings.get('homeLayout'))?.value).toEqual([samba, jive]);
});
