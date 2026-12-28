// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { db } from '@/core/db';
import { initI18n } from '@/core/i18n';
import { SelectableTrackList } from '@/features/library/components/SelectableTrackList';
import { AddTracksSheet } from '@/features/library/sheets/AddTracksSheet';
import { EditTrackSheet } from '@/features/library/sheets/EditTrackSheet';
import { makeTrack } from '../helpers/tracks';

beforeAll(async () => {
  await initI18n('es');
  // jsdom no implementa `matchMedia` ni los métodos de `<dialog>`.
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

beforeEach(() => db.tracks.clear());

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

function openAdd(onAdd: () => Promise<void>) {
  const onClose = vi.fn();
  render(<AddTracksSheet title="Agregar canciones" tracks={[makeTrack()]} emptyText="" onAdd={onAdd} onClose={onClose} />);
  fireEvent.click(screen.getByRole('checkbox'));
  return onClose;
}

test('agregar dos veces mientras se guarda agrega una sola', async () => {
  let finish!: () => void;
  const onAdd = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  const onClose = openAdd(onAdd);
  click('Agregar 1 canción');
  click('Agregar 1 canción');
  expect(onAdd).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('si falla al agregar, lo dice en el panel y se puede volver a intentar', async () => {
  const onAdd = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error()).mockResolvedValueOnce();
  const onClose = openAdd(onAdd);
  click('Agregar 1 canción');
  const alert = await screen.findByRole('alert');
  expect(screen.getByRole('dialog').contains(alert)).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => click('Agregar 1 canción'));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('si falla al editar, lo dice en el panel y no se pierde lo escrito', async () => {
  vi.spyOn(db.tracks, 'update').mockRejectedValueOnce(new Error());
  const onClose = vi.fn();
  render(<EditTrackSheet track={makeTrack()} onClose={onClose} />);
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Otro' } });
  click('Guardar');
  const alert = await screen.findByRole('alert');
  expect(screen.getByRole('dialog').contains(alert)).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByLabelText<HTMLInputElement>('Título').value).toBe('Otro');
});

test.each([
  ['', null],
  ['jive', 'jive'],
])('cambiar el baile de varias pide elegir antes de guardar: «%s»', async (value, expected) => {
  const tracks = ['a', 'b'].map((id) => makeTrack({ id, title: id, danceId: 'samba' }));
  await db.tracks.bulkAdd(tracks);
  render(<SelectableTrackList tracks={tracks} />);
  click('Seleccionar');
  click('Todas');
  click('Cambiar baile');
  const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Guardar' });
  expect(save.disabled).toBe(true);
  // "Sin baile" también vale, pero hay que elegirlo.
  fireEvent.change(screen.getByLabelText('Baile'), { target: { value } });
  expect(save.disabled).toBe(false);
  fireEvent.click(save);
  await vi.waitFor(async () => expect((await db.tracks.toArray()).map(({ danceId }) => danceId)).toEqual([expected, expected]));
});
