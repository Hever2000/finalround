import type { Workout } from '@/domain/workout';
import { db } from './database';

/** Los más nuevos primero. */
export async function listWorkouts(): Promise<Workout[]> {
  return (await db.workouts.orderBy('startedAt').toArray()).toReversed();
}

/** Se guarda varias veces mientras suena: cada una reemplaza la anterior. */
export async function saveWorkout(workout: Workout): Promise<void> {
  await db.workouts.put(workout);
}

export const deleteWorkouts = (ids: readonly string[]): Promise<void> => db.workouts.bulkDelete([...ids]);
