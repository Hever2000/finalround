import Dexie from 'dexie';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { squareImage } from '@/core/covers/extractCover';
import {
  db, deleteRoutine, deleteWorkouts, listRoutines, listWorkouts, loadProfile, loadRoutineDraft, loadSettings, overwriteRoutine, renameRoutine,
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
  day: '2026-01-01', source: 'routine', folders: {}, songs: {},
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
  await deleteWorkouts(['b']);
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
  expect(current.verno).toBe(8);
  await current.delete();
});

it('actualizar desde la versión 6 elige el 2.º Highlight en lo ya guardado y deja las canciones por analizar', async () => {
  const name = 'actualizacion-highlights';
  // El esquema publicado en la 0.3.
  const old = new Dexie(name);
  old.version(6).stores({
    tracks: 'id, danceId, fingerprint, createdAt', audioFiles: 'trackId', collections: 'id, kind, *trackIds', settings: 'key',
    playerState: 'key', simulations: 'id, createdAt', renderParts: '[renderId+index], renderId', covers: 'trackId, tries',
    routines: 'id, createdAt', workouts: 'id, day',
  });
  const { highlight: _, ...setup } = createSetup('latin');
  const { highlight: __, ...standard } = createSetup('standard');
  const track = makeTrack({ id: 'paso', danceId: 'pasoDoble' });
  const plan = { totalSec: 3600, customTimes: false, blocks: [{ id: 'final-1', kind: 'final', setup, name: null }, { id: 'samba', kind: 'dance', danceId: 'samba', durationSec: 60 }] };
  await old.table('tracks').add(track);
  await old.table('simulations').add({ id: 's', name: 'Final', setup, createdAt: 1, updatedAt: 1 });
  await old.table('routines').add({ id: 'r', name: 'Rutina', plan, createdAt: 1, updatedAt: 1 });
  await old.table('settings').bulkAdd([
    { key: 'simulatorDraft', value: { discipline: 'latin', drafts: { latin: setup, standard } } },
    { key: 'routineDraft', value: { plan, savedId: 'r' } },
  ]);
  old.close();

  const current = new FinalRoundDatabase(name);
  const upgraded = { ...setup, highlight: 2 };
  const upgradedPlan = { ...plan, blocks: [{ ...plan.blocks[0], setup: upgraded }, plan.blocks[1]] };
  expect(await current.simulations.toArray()).toMatchObject([{ setup: upgraded }]);
  expect((await current.routines.get('r'))?.plan).toEqual(upgradedPlan);
  expect((await current.settings.get('routineDraft'))?.value).toEqual({ plan: upgradedPlan, savedId: 'r' });
  expect((await current.settings.get('simulatorDraft'))?.value).toMatchObject({ drafts: { latin: upgraded, standard: { highlight: 2 } } });
  expect(await current.tracks.toArray()).toEqual([track]);
  await current.delete();
});

it('actualizar desde la versión 5 conserva los entrenamientos y les suma el día, sin inventar canciones', async () => {
  const name = 'actualizacion-historial';
  // El esquema publicado en la 0.3.0.
  const old = new Dexie(name);
  old.version(5).stores({
    tracks: 'id, danceId, fingerprint, createdAt', audioFiles: 'trackId', collections: 'id, kind, *trackIds', settings: 'key',
    playerState: 'key', simulations: 'id, createdAt', renderParts: '[renderId+index], renderId', covers: 'trackId, tries',
    routines: 'id, createdAt', workouts: 'id, startedAt',
  });
  const before = {
    id: 'viejo', startedAt: new Date(2026, 11, 20, 23, 30).getTime(), totalSec: 900, dances: { samba: 600, tango: 200 },
    finals: 1, routineName: 'Martes', completed: true,
  };
  const routine = { id: 'r', name: 'Martes', plan: toggleDance(createRoutine(), 'samba', []), createdAt: 1, updatedAt: 1 };
  await old.table('workouts').add(before);
  await old.table('routines').add(routine);
  await old.table('tracks').add(makeTrack({ id: 'tema' }));
  old.close();

  const current = new FinalRoundDatabase(name);
  expect(await current.workouts.toArray()).toEqual([{ ...before, day: '2026-12-20', source: 'routine', songs: {}, folders: {} }]);
  expect(await current.routines.toArray()).toEqual([routine]);
  expect(await current.tracks.count()).toBe(1);
  current.close();
  // Abrir de nuevo no convierte otra vez ni duplica.
  const again = new FinalRoundDatabase(name);
  expect(await again.workouts.count()).toBe(1);
  await again.delete();
});
