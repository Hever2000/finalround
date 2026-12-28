// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createBackup, restoreBackup, BackupError } from '@/core/backup';
import { analyzeFile, listenToMicrophone } from '@/core/bpm';
import type { MicrophoneCallbacks } from '@/core/bpm/microphone';
import {
  addTrack, createCollection, createCollectionInNewFolder, createFolder, createSimulation, db, editHomeLayout, organizeByTitle, setFavorite,
} from '@/core/db';
import { importTracks } from '@/core/import';
import { initI18n } from '@/core/i18n';
import { countUse } from '@/core/usage';
import { createSetup } from '@/domain/simulation';
import { TapPanel } from '@/features/bpm/components/TapPanel';
import { analyzeTrack } from '@/features/bpm/fileAnalysis';
import { useMicrophone } from '@/features/bpm/useMicrophone';
import { openImport, runImport } from '@/features/library/importStore';
import { updateProfile } from '@/features/profile/profileStore';
import { saveDraft } from '@/features/routine/draftStore';
import { startBackup, startRestore } from '@/features/settings/backupStore';
import { makeTrack } from '../helpers/tracks';

vi.mock('@/core/usage', async (original) => ({ ...(await original<typeof import('@/core/usage')>()), countUse: vi.fn() }));
vi.mock('@/core/import', async (original) => ({ ...(await original<typeof import('@/core/import')>()), importTracks: vi.fn() }));
vi.mock('@/core/bpm', async (original) => ({
  ...(await original<typeof import('@/core/bpm')>()),
  analyzeFile: vi.fn(),
  listenToMicrophone: vi.fn(),
}));
vi.mock('@/core/backup', async (original) => ({
  ...(await original<typeof import('@/core/backup')>()),
  createBackup: vi.fn(),
  restoreBackup: vi.fn(),
}));

const counted = () => vi.mocked(countUse).mock.calls.map(([name]) => name);

beforeEach(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  await initI18n('es');
  await Promise.all(db.tables.map((table) => table.clear()));
  vi.clearAllMocks();
});
afterEach(cleanup);

test('carpetas, playlists, finales guardadas, favoritas, orden por título, Inicio y perfil', async () => {
  const folder = await createFolder('Shows');
  await createCollection(folder, 'Lunes');
  await createCollectionInNewFolder('Otra', 'Martes', []);
  await createSimulation('Final', createSetup('latin'));
  await addTrack(makeTrack({ id: 'a', title: 'Samba del sol', danceId: null }), new Blob(['a']), null);
  await setFavorite('a', true);
  await setFavorite('a', false);
  await organizeByTitle();
  // Ya no queda nada por ordenar.
  await organizeByTitle();
  await editHomeLayout([], () => ['dance:samba']);
  await updateProfile({ name: 'Ana', description: '', photo: null });
  expect(counted()).toEqual(['folder', 'playlist', 'folder', 'playlist', 'finalSaved', 'favorite', 'organize', 'home', 'profile']);
  expect(countUse).toHaveBeenCalledWith('home', { oncePerOpen: true });
});

test('lo que no se pudo guardar no cuenta', async () => {
  await expect(createCollection('no-existe', 'Lunes')).rejects.toThrow();
  await expect(saveDraft({ folders: [], collections: [] }, () => Promise.reject(new Error('sin espacio')))).rejects.toThrow();
  expect(counted()).toEqual([]);
  await saveDraft({ folders: [], collections: [] }, async () => 'r');
  expect(counted()).toEqual(['routineSaved']);
});

test('importar cuenta una vez, si entró al menos una canción', async () => {
  const file = new File(['x'], 'x.mp3');
  vi.mocked(importTracks).mockResolvedValueOnce([{ status: 'failed' }] as never);
  openImport();
  await runImport([file]);
  expect(counted()).toEqual([]);
  vi.mocked(importTracks).mockResolvedValueOnce([{ status: 'failed' }, { status: 'imported' }, { status: 'imported' }] as never);
  openImport();
  await runImport([file]);
  expect(counted()).toEqual(['import']);
});

test('la copia y la restauración cuentan cuando terminan bien', async () => {
  vi.mocked(createBackup).mockRejectedValueOnce(new BackupError('empty' as never));
  await startBackup();
  vi.mocked(restoreBackup).mockRejectedValueOnce(new BackupError('empty' as never));
  await startRestore([]);
  expect(counted()).toEqual([]);
  vi.mocked(createBackup).mockResolvedValueOnce({ files: [], skipped: [] });
  await startBackup();
  vi.mocked(restoreBackup).mockResolvedValueOnce({} as never);
  await startRestore([]);
  expect(counted()).toEqual(['backup', 'restore']);
});

test('el BPM de una canción cuenta solo si se pudo medir', async () => {
  const track = makeTrack({ id: 'a', title: 'Samba', danceId: 'samba' });
  await addTrack(track, new Blob(['a']), null);
  vi.mocked(analyzeFile).mockResolvedValueOnce({ kind: 'problem', problem: 'unclear' });
  analyzeTrack(track);
  await vi.waitFor(() => expect(analyzeFile).toHaveBeenCalledOnce());
  vi.mocked(analyzeFile).mockResolvedValueOnce({ kind: 'estimate', estimate: {} as never });
  analyzeTrack(track);
  await vi.waitFor(() => expect(counted()).toEqual(['bpmFile']));
});

test('el micrófono cuenta cuando empieza a escuchar, no si se negó el permiso', () => {
  let callbacks!: MicrophoneCallbacks;
  vi.mocked(listenToMicrophone).mockImplementation((_engine, _range, given) => {
    callbacks = given;
    return { stop: () => undefined };
  });
  const { result } = renderHook(useMicrophone);
  act(() => result.current.start('samba'));
  act(() => callbacks.onFailure('denied' as never));
  expect(counted()).toEqual([]);
  act(() => result.current.start('samba'));
  act(() => callbacks.onListening());
  expect(counted()).toEqual(['bpmMic']);
});

test('marcar el tempo a mano cuenta una vez por medición, no por toque', () => {
  render(<TapPanel />);
  const pad = screen.getAllByRole('button')[0]!;
  let at = 1000;
  vi.spyOn(Event.prototype, 'timeStamp', 'get').mockImplementation(() => at);
  fireEvent.pointerDown(pad, { button: 0 });
  expect(counted()).toEqual([]);
  for (let tap = 0; tap < 12; tap += 1) {
    at += 500;
    fireEvent.pointerDown(pad, { button: 0 });
  }
  expect(counted()).toEqual(['bpmTap']);
});
