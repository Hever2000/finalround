import { createId } from '@/core/id';
import type { RoutineDraft } from '@/domain/routine';
import { DEFAULT_SETTINGS, type Settings } from '@/domain/settings';
import type { SimulationDrafts } from '@/domain/simulation';
import { db, type SavedPlayerState } from './database';

type AutosavedKey = 'simulatorDraft' | 'routineDraft' | 'library';

/** Con la versión de la base: un cambio de esquema no convierte lo que quedó acá. */
const pendingKey = (key: AutosavedKey) => `finalround.pending.${db.verno}.${key}`;

/**
 * Guardado automático. Si la página se cierra enseguida, el navegador puede
 * descartar la escritura en IndexedDB, aun ya confirmada con `commit()`. Por eso
 * queda antes una copia en localStorage, que es inmediato, hasta que se complete.
 * Mientras exista, esa copia es lo último que se eligió.
 */
async function autosave<Value>(key: AutosavedKey, value: Value, write: () => Promise<unknown>): Promise<void> {
  // El id distingue dos guardados iguales: solo el último en curso retira la copia.
  const copy = JSON.stringify({ id: createId(), value });
  try {
    localStorage.setItem(pendingKey(key), copy);
  } catch {
    // Sin lugar para esta copia, la anterior ya sería más vieja que lo guardado.
    discardPending(key);
  }
  await write();
  if (readPending(key) === copy) discardPending(key);
}

async function restore<Value>(key: AutosavedKey, read: () => Promise<Value | null>): Promise<Value | null> {
  const copy = readPending(key);
  return copy === null ? read() : (JSON.parse(copy) as { value: Value }).value;
}

function readPending(key: AutosavedKey): string | null {
  try {
    return localStorage.getItem(pendingKey(key));
  } catch {
    return null;
  }
}

function discardPending(key: AutosavedKey): void {
  try {
    localStorage.removeItem(pendingKey(key));
  } catch {
    // Sin acceso a localStorage tampoco hay copia.
  }
}

export async function loadSettings(): Promise<Settings> {
  const row = await db.settings.get('app');
  return { ...DEFAULT_SETTINGS, ...(row?.key === 'app' ? row.value : null) };
}

export async function saveSettings(value: Settings): Promise<void> {
  await db.settings.put({ key: 'app', value });
}

export function loadSimulationDrafts(): Promise<SimulationDrafts | null> {
  return restore('simulatorDraft', async () => {
    const row = await db.settings.get('simulatorDraft');
    return row?.key === 'simulatorDraft' ? row.value : null;
  });
}

export function saveSimulationDrafts(value: SimulationDrafts): Promise<void> {
  return autosave('simulatorDraft', value, () => db.settings.put({ key: 'simulatorDraft', value }));
}

export function loadRoutineDraft(): Promise<RoutineDraft | null> {
  return restore('routineDraft', async () => {
    const row = await db.settings.get('routineDraft');
    return row?.key === 'routineDraft' ? row.value : null;
  });
}

export function saveRoutineDraft(value: RoutineDraft): Promise<void> {
  return autosave('routineDraft', value, () => db.settings.put({ key: 'routineDraft', value }));
}

export type PlayerStateSnapshot = Omit<SavedPlayerState, 'key'>;

export function loadPlayerState(): Promise<PlayerStateSnapshot | null> {
  return restore('library', async () => (await db.playerState.get('library')) ?? null);
}

export function savePlayerState(state: PlayerStateSnapshot): Promise<void> {
  return autosave('library', state, () => db.playerState.put({ ...state, key: 'library' }));
}
