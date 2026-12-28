// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Outlet, RouterProvider, ScrollRestoration, createMemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  createCollection, createFolder, db, deleteCollection, deleteFolder, deleteTracks, editHomeLayout, listTracks, moveCollectionToNewFolder, setFavorite,
} from '@/core/db';
import { initI18n } from '@/core/i18n';
import { AllTracksPage, CollectionPage, FolderPage, LibraryPage, useHomeLayout, useLibrary, type HomeChoice, type Library } from '@/features/library';
import { remember } from '@/features/library/remembered';
import { makeTrack } from '../helpers/tracks';

const songs = Array.from({ length: 50 }, (_, index) => makeTrack({ id: `t${index}`, title: `Tema ${index}` }));

let watching: MutationObserver | undefined;

beforeAll(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  window.scrollTo = vi.fn() as never;
  await initI18n('es');
});
beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  await db.tracks.bulkAdd(songs);
});
afterEach(() => {
  watching?.disconnect();
  cleanup();
});

/** Lo que devuelven los dos datos en el primer dibujo de una pantalla nueva. */
function firstRender(): { library: Library | undefined; home: HomeChoice | undefined } {
  const seen: { library: Library | undefined; home: HomeChoice | undefined }[] = [];
  function Probe() {
    seen.push({ library: useLibrary(), home: useHomeLayout() });
    return null;
  }
  render(<Probe />).unmount();
  return seen[0]!;
}
/** `vi.waitFor`: el de Testing Library mira la página, y cada prueba la cambia. */
const warm = () => vi.waitFor(() => expect(firstRender()).toMatchObject({ library: { tracks: { length: 50 } }, home: {} }));

/** Todo lo que se llegó a ver, aunque durara un instante. */
function watchText(ui: ReactNode, path: string, route: string) {
  const texts: string[] = [];
  watching?.disconnect();
  const observer = new MutationObserver(() => texts.push(document.body.textContent ?? ''));
  watching = observer;
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  render(<RouterProvider router={createMemoryRouter([{ path: route, element: ui }], { initialEntries: [path] })} />);
  texts.push(document.body.textContent ?? '');
  return texts;
}

it('al volver a una lista, el desplazamiento se recupera con las filas ya puestas', async () => {
  const rowsAtRestore: number[] = [];
  vi.mocked(window.scrollTo).mockImplementation(((_x: number, y: number) => {
    if (y === 900) rowsAtRestore.push(document.querySelectorAll('li').length);
  }) as never);
  const router = createMemoryRouter([
    {
      element: (
        <>
          <Outlet />
          <ScrollRestoration />
        </>
      ),
      children: [{ path: '/', element: <AllTracksPage /> }, { path: '/player', element: <p>reproductor</p> }],
    },
  ]);
  render(<RouterProvider router={router} />);
  await waitFor(() => expect(document.querySelectorAll('li')).toHaveLength(50));
  await warm();
  Object.defineProperty(window, 'scrollY', { value: 900, configurable: true });
  await act(() => router.navigate('/player'));
  // También si en el reproductor se la marcó como favorita.
  await act(() => setFavorite('t3', true));
  await warm();
  await act(() => router.navigate(-1));
  expect(rowsAtRestore).toEqual([50]);
});

it('una carpeta y una playlist recién creadas nunca aparecen como inexistentes', async () => {
  await warm();
  const folderId = await createFolder('Clases');
  const folderTexts = watchText(<FolderPage />, `/f/${folderId}`, '/f/:folderId');
  await screen.findByRole('heading', { name: 'Clases' });
  cleanup();
  await warm();
  const playlistId = await createCollection(folderId, 'Lunes', ['t1']);
  const playlistTexts = watchText(<CollectionPage />, `/c/${playlistId}`, '/c/:collectionId');
  await screen.findByRole('heading', { name: 'Lunes' });
  expect([...folderTexts, ...playlistTexts].filter((text) => /ya no existe/.test(text))).toEqual([]);
});

it('después de eliminar, ninguna pantalla vuelve a mostrar lo que ya no está', async () => {
  const folderId = await createFolder('Clases');
  const playlistId = await createCollection(folderId, 'Lunes', []);
  await warm();
  await deleteCollection(playlistId);
  const inFolder = watchText(<FolderPage />, `/f/${folderId}`, '/f/:folderId');
  await screen.findByRole('heading', { name: 'Clases' });
  cleanup();
  await warm();
  await deleteFolder(folderId);
  const inLibrary = watchText(<LibraryPage />, '/library', '/library');
  await screen.findAllByText('50');
  expect(inFolder.filter((text) => text.includes('Lunes'))).toEqual([]);
  expect(inLibrary.filter((text) => text.includes('Clases'))).toEqual([]);
});

it.each<[string, () => Promise<unknown>]>([
  ['eliminar una canción', () => deleteTracks(['t1'])],
  ['mover una playlist a una carpeta nueva', async () => moveCollectionToNewFolder((await db.collections.toCollection().first())!.id, 'Otra')],
  ['restaurar una base', () => db.transaction('rw', db.tracks, db.collections, async () => {
    await db.collections.clear();
    await db.tracks.bulkPut([makeTrack({ id: 'nueva' })]);
  })],
])('%s descarta lo recordado antes de seguir', async (_name, write) => {
  await createCollection(await createFolder('Clases'), 'Lunes', ['t1']);
  await warm();
  await write();
  expect(firstRender().library).toBeUndefined();
});

it('cambiar Inicio descarta el orden recordado', async () => {
  await warm();
  await editHomeLayout(['dance:samba', 'dance:jive'], () => ['dance:jive']);
  expect(firstRender().home).toBeUndefined();
  await vi.waitFor(() => expect(firstRender().home).toEqual({ layout: ['dance:jive'], customized: true }));
});

it('una lectura que se cruza con un cambio no queda recordada', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const read = vi.fn(async () => {
    const tracks = await listTracks();
    if (read.mock.calls.length === 1) await gate;
    return tracks.length;
  });
  const recall = remember([db.tracks], read);
  recall();
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  await new Promise((resolve) => setTimeout(resolve, 50));
  await deleteTracks(['t1']);
  release();
  await gate;
  expect(recall()).toBeUndefined();
  await waitFor(() => expect(recall()).toBe(49));
});

it('si la base no se puede leer, no recuerda nada y no falla', async () => {
  const read = vi.fn(() => Promise.reject(new Error('sin base')));
  const recall = remember([db.tracks], read);
  recall();
  await waitFor(() => expect(read).toHaveBeenCalled());
  expect(recall()).toBeUndefined();
});
