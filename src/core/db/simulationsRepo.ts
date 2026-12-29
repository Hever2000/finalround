import type { SavedSimulation, SimulationSetup } from '@/domain/simulation';
import { createId } from '../id';
import { countUse } from '../usage';
import { db, type RenderPartRow } from './database';

/** Las más nuevas primero. */
export async function listSimulations(): Promise<SavedSimulation[]> {
  return (await db.simulations.orderBy('createdAt').toArray()).toReversed();
}

export async function createSimulation(name: string, setup: SimulationSetup): Promise<string> {
  const now = Date.now();
  const id = createId();
  await db.simulations.add({ id, name: name.trim(), setup, createdAt: now, updatedAt: now });
  countUse('finalSaved');
  return id;
}

export async function renameSimulation(id: string, name: string): Promise<void> {
  await db.simulations.update(id, { name: name.trim(), updatedAt: Date.now() });
}

export async function overwriteSimulation(id: string, setup: SimulationSetup): Promise<void> {
  await db.simulations.update(id, { setup, updatedAt: Date.now() });
}

export const deleteSimulation = (id: string): Promise<void> => db.simulations.delete(id);

// --- Tramos temporales del render ---

export async function addRenderPart(part: RenderPartRow): Promise<void> {
  await db.renderParts.add(part);
}

export async function listRenderParts(renderId: string): Promise<Blob[]> {
  const rows = await db.renderParts.where('renderId').equals(renderId).sortBy('index');
  return rows.map((row) => row.blob);
}

export async function deleteRenderParts(renderId: string): Promise<void> {
  await db.renderParts.where('renderId').equals(renderId).delete();
}

export const clearRenderParts = (): Promise<void> => db.renderParts.clear();
