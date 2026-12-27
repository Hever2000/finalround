import { beforeEach, expect, it, vi } from 'vitest';
import type { Collection } from '@/domain/collection';
import type { Folder } from '@/domain/folder';
import { createRoutine, createRoutineDraft, isSamePlan, setTotal, togglePlaylist, withPlaylistSongs, type RoutinePlan } from '@/domain/routine';
import { openRoutine, saveDraft, updateRoutine, useRoutineDraft } from '@/features/routine/draftStore';
import { makeTrack } from '../helpers/tracks';

const stamp = { order: 0, createdAt: 1, updatedAt: 1 };
const tracks = [makeTrack({ id: 'a' }), makeTrack({ id: 'b' })];
const folders: Folder[] = [{ id: 'f', name: 'Bachata', ...stamp }];
const playlist = (name: string): Collection => ({ id: 'p', folderId: 'f', name, trackIds: ['a', 'b'], ...stamp });
const origin = { folderId: 'f', folderName: 'Bachata', playlist: { id: 'p', name: 'Básicos' } };
const plan = () => togglePlaylist(createRoutine(), origin, ['a', 'b'], tracks);
const draft = () => useRoutineDraft.getState();

beforeEach(() => useRoutineDraft.setState(createRoutineDraft()));

it('después de guardar con la playlist renombrada, borrarla no deja cambios sin guardar', async () => {
  openRoutine({ id: 'r', name: 'Mezcla', plan: plan(), createdAt: 1, updatedAt: 1 });
  let stored: RoutinePlan | null = null;
  await saveDraft({ folders, collections: [playlist('Nivel 1')] }, async (saved) => {
    stored = saved;
    return 'r';
  });
  const gone = (some: RoutinePlan) => withPlaylistSongs(some, folders, []);
  expect(gone(stored!).blocks[0]).toMatchObject({ origin: { playlist: { name: 'Nivel 1' } } });
  expect(isSamePlan(gone(stored!), gone(draft().plan))).toBe(true);
  expect(draft().savedId).toBe('r');
});

it('lo que se cambia mientras se guarda no se pierde', async () => {
  updateRoutine(plan);
  await saveDraft({ folders, collections: [playlist('Nivel 1')] }, async () => {
    updateRoutine((current) => setTotal(current, 1800, tracks));
    return 'nueva';
  });
  expect(draft()).toMatchObject({ savedId: 'nueva', plan: { totalSec: 1800 } });
});

it('abrir otra rutina mientras se guarda no la mezcla con la anterior', async () => {
  openRoutine({ id: 'r', name: 'Mezcla', plan: plan(), createdAt: 1, updatedAt: 1 });
  await saveDraft({ folders, collections: [playlist('Nivel 1')] }, async () => {
    openRoutine({ id: 'otra', name: 'Otra', plan: createRoutine(), createdAt: 1, updatedAt: 1 });
    return 'r';
  });
  expect(draft().savedId).toBe('otra');
});

it('si no se pudo guardar, el borrador queda como estaba', async () => {
  updateRoutine(plan);
  const before = draft();
  await expect(saveDraft({ folders, collections: [playlist('Nivel 1')] }, vi.fn().mockRejectedValue(new Error('sin espacio')))).rejects.toThrow();
  expect(draft()).toBe(before);
});
