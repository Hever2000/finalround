import type { RoutinePlan, SavedRoutine } from '@/domain/routine';
import { createId } from '../id';
import { db } from './database';

/** Las más nuevas primero. */
export async function listRoutines(): Promise<SavedRoutine[]> {
  return (await db.routines.orderBy('createdAt').toArray()).toReversed();
}

export async function saveNewRoutine(name: string, plan: RoutinePlan): Promise<string> {
  const now = Date.now();
  const id = createId();
  await db.routines.add({ id, name: name.trim(), plan, createdAt: now, updatedAt: now });
  return id;
}

export async function renameRoutine(id: string, name: string): Promise<void> {
  await db.routines.update(id, { name: name.trim(), updatedAt: Date.now() });
}

export async function overwriteRoutine(id: string, plan: RoutinePlan): Promise<void> {
  await db.routines.update(id, { plan, updatedAt: Date.now() });
}

export const deleteRoutine = (id: string): Promise<void> => db.routines.delete(id);
