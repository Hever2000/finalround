import Dexie from 'dexie';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { squareImage } from '@/core/covers/extractCover';
import {
  db, deleteRoutine, deleteWorkout, listRoutines, listWorkouts, loadProfile, loadRoutineDraft, loadSettings, overwriteRoutine, renameRoutine,
  saveNewRoutine, saveProfile, saveRoutineDraft, saveWorkout,
} from '@/core/db';
import { FinalRoundDatabase } from '@/core/db/database';
import { createRoutine, createRoutineDraft, toggleDance } from '@/domain/routine';
import { createSetup } from '@/domain/simulation';
import type { Workout } from '@/domain/workout';
import { makeTrack } from '../helpers/tracks';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});
afterEach(() => vi.unstubAllGlobals());

const workout = (id: string, startedAt: number, totalSec = 90): Workout => ({
  id, startedAt, totalSec, dances: { samba: 90 }, finals: 0, routineName: null, completed: false,
});

it('guarda, renombra, reemplaza y borra rutinas', async () => {
  const plan = toggleDance(createRoutine(), 'samba', []);
  const id = await saveNewRoutine(' Martes ', plan);
  expect(await listRoutines()).toMatchObject([{ id, name: 'Martes', plan }]);
  await renameRoutine(id, 'Jueves');
  const longer = toggleDance(plan, 'rumba', []);
  await overwriteRoutine(id, longer);
  expect(await listRoutines()).toMatchObject([{ id, name: 'Jueves', plan: longer }]);
  await deleteRoutine(id);
  expect(await listRoutines()).toEqual([]);
});

it('un entrenamiento guardado varias veces es uno solo; los nuevos van primero', async () => {
  await saveWorkout(workout('a', 1));
  await saveWorkout(workout('b', 2));
  await saveWorkout(workout('a', 1, 300));
  expect((await listWorkouts()).map(({ id, totalSec }) => [id, totalSec])).toEqual([['b', 90], ['a', 300]]);
  await deleteWorkout('b');
  expect(await listWorkouts()).toHaveLength(1);
});

it('perfil y borrador conviven con las preferencias', async () => {
  expect(await loadProfile()).toEqual({ name: '', description: '', photo: null });
  expect(await loadRoutineDraft()).toBeNull();
  await saveProfile({ name: 'Ana', description: 'Latin', photo: new Blob(['foto']) });
  const draft = { ...createRoutineDraft(), savedId: 'r' };
  await saveRoutineDraft(draft);
  const profile = await loadProfile();
  expect(profile).toMatchObject({ name: 'Ana', description: 'Latin' });
  expect(await profile.photo?.text()).toBe('foto');
  expect(await loadRoutineDraft()).toEqual(draft);
  expect(await loadSettings()).toEqual({ language: 'auto', theme: 'dark' });
});

it('la foto de perfil se recorta al centro, en 512 como mucho', async () => {
  const drawImage = vi.fn();
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({ fillRect: vi.fn(), drawImage }),
    toBlob: (done: (blob: Blob) => void, type: string) => done(new Blob(['jpg'], { type })),
  };
  const close = vi.fn();
  vi.stubGlobal('document', { createElement: () => canvas });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 3000, close }));
  expect((await squareImage(new Blob(['foto']))).type).toBe('image/jpeg');
  expect(drawImage.mock.calls[0]!.slice(1)).toEqual([500, 0, 3000, 3000, 0, 0, 512, 512]);
  expect(close).toHaveBeenCalledOnce();
  vi.stubGlobal('createImageBitmap', async () => {
    throw new DOMException('dañada', 'InvalidStateError');
  });
  await expect(squareImage(new Blob(['x']))).rejects.toThrow();
});

it('actualizar desde la versión 4 conserva la biblioteca y las finales guardadas', async () => {
  const name = 'actualizacion-rutinas';
  // El esquema publicado en la 0.2.1.
  const old = new Dexie(name);
  old.version(4).stores({
    tracks: 'id, danceId, fingerprint, createdAt', audioFiles: 'trackId', collections: 'id, kind, *trackIds', settings: 'key',
    playerState: 'key', simulations: 'id, createdAt', renderParts: '[renderId+index], renderId', covers: 'trackId, tries',
  });
  const track = makeTrack({ id: 'viejo', danceId: 'samba', bpm: 101.5, bpmSource: 'manual' });
  // Un descanso de 30 elegido a propósito: la conversión de la versión 4 no debe repetirse.
  const setup = { ...createSetup('latin'), restSec: 30 };
  const saved = { id: 's', name: 'Final', setup, createdAt: 1, updatedAt: 1 };
  const draft = { key: 'simulatorDraft', value: { discipline: 'latin', drafts: { latin: setup, standard: createSetup('standard') } } };
  await old.table('tracks').add(track);
  await old.table('audioFiles').add({ trackId: 'viejo', blob: new Blob(['audio original']) });
  await old.table('covers').add({ trackId: 'viejo', image: null, thumb: null });
  await old.table('simulations').add(saved);
  await old.table('settings').add(draft);
  old.close();

  const current = new FinalRoundDatabase(name);
  expect(await current.tracks.toArray()).toEqual([track]);
  expect(await (await current.audioFiles.get('viejo'))?.blob.text()).toBe('audio original');
  expect(await current.simulations.toArray()).toEqual([saved]);
  expect(await current.settings.get('simulatorDraft')).toEqual(draft);
  expect(await current.covers.count()).toBe(1);
  expect(await current.routines.count()).toBe(0);
  expect(await current.workouts.count()).toBe(0);
  expect(current.verno).toBe(5);
  await current.delete();
});
