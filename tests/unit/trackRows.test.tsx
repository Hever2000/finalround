// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { initI18n } from '@/core/i18n';
import { TrackList } from '@/features/library';
import { SelectableTrackList } from '@/features/library/components/SelectableTrackList';
import { player } from '@/features/player';
import { makeTrack } from '../helpers/tracks';

const drawn = vi.hoisted((): string[] => []);
vi.mock('@/features/artwork', () => ({
  Artwork: ({ track }: { track: { id: string } }) => {
    drawn.push(track.id);
    return null;
  },
}));

const songs = Array.from({ length: 20 }, (_, index) => makeTrack({ id: `t${index}`, title: `Tema ${index}` }));
/** Como los devuelve otra lectura de la base: los mismos datos en objetos nuevos. */
const reread = () => songs.map((song) => ({ ...song }));

beforeAll(async () => {
  await initI18n('es');
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
beforeEach(() => void (drawn.length = 0));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('abrir el menú de una canción no vuelve a dibujar las filas', () => {
  render(<TrackList tracks={songs} />);
  drawn.length = 0;
  // Cada fila tiene dos botones: reproducir y el menú.
  fireEvent.click(screen.getAllByRole('button', { name: /Tema 3$/ })[1]!);
  expect(screen.getByRole('dialog', { name: 'Tema 3' })).toBeTruthy();
  expect(drawn).toEqual([]);
});

it('al releer la base solo se dibuja la canción que cambió', () => {
  const view = render(<TrackList tracks={songs} />);
  drawn.length = 0;
  view.rerender(<TrackList tracks={reread()} />);
  expect(drawn).toEqual([]);
  view.rerender(<TrackList tracks={reread().map((song) => (song.id === 't5' ? { ...song, title: 'Otro' } : song))} />);
  expect(drawn).toEqual(['t5']);
  expect(screen.getByText('Otro')).toBeTruthy();
});

it('tocar una fila reproduce la lista de ahora, desde ahí y con su playlist', () => {
  const play = vi.spyOn(player, 'playTracks').mockReturnValue(undefined as never);
  const view = render(<TrackList tracks={songs.slice(0, 3)} collectionId="lunes" />);
  // La fila de t1 no cambia de lugar, pero lo que la rodea sí.
  view.rerender(<TrackList tracks={[songs[7]!, songs[1]!, songs[9]!]} collectionId="martes" />);
  fireEvent.click(screen.getByRole('button', { name: 'Reproducir Tema 1' }));
  expect(play).toHaveBeenLastCalledWith(['t7', 't1', 't9'], 1, { playlistId: 'martes' });
  view.rerender(<TrackList tracks={[songs[1]!, songs[7]!]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Reproducir Tema 1' }));
  expect(play).toHaveBeenLastCalledWith(['t1', 't7'], 0, { playlistId: undefined });
});

it('marcar una canción dibuja solo su fila, y se pueden marcar varias', () => {
  render(<SelectableTrackList tracks={songs} />);
  act(() => screen.getByRole('button', { name: 'Seleccionar' }).click());
  drawn.length = 0;
  fireEvent.click(screen.getByRole('checkbox', { name: /Tema 4/ }));
  expect(drawn).toEqual(['t4']);
  fireEvent.click(screen.getByRole('checkbox', { name: /Tema 6/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Tema 4/ }));
  expect(screen.getAllByRole<HTMLInputElement>('checkbox').filter((box) => box.checked)).toHaveLength(1);
  expect(screen.getByRole('status').textContent).toMatch(/^1 /);
});

it('cambiar el baile de varias pide elegir uno: guardar sin elegir se lo quitaría a todas', () => {
  render(<SelectableTrackList tracks={songs} />);
  act(() => screen.getByRole('button', { name: 'Seleccionar' }).click());
  fireEvent.click(screen.getByRole('checkbox', { name: /Tema 4/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar baile' }));
  const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Guardar' });
  expect(save.disabled).toBe(true);
  // «Sin baile» sigue siendo una opción, pero elegida a propósito.
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '' } });
  expect(save.disabled).toBe(false);
});
