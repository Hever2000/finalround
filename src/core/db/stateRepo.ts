import type { Table } from 'dexie';
import { DEFAULT_SETTINGS, type Settings } from '@/domain/settings';
import type { SimulationDrafts } from '@/domain/simulation';
import { db, type SavedPlayerState } from './database';

/**
 * Guardado automático: se confirma en el momento. Si se espera la respuesta para
 * confirmar, como hace Dexie por su cuenta, el navegador descarta la escritura
 * cuando la página se cierra antes de que llegue.
 */
async function saveNow<Row, Key>(table: Table<Row, Key>, row: Row): Promise<void> {
  await db.transaction('rw', table, async (transaction) => {
    const saved = table.put(row);
    transaction.idbtrans.commit();
    await saved;
  });
}

export async function loadSettings(): Promise<Settings> {
  const row = await db.settings.get('app');
  return { ...DEFAULT_SETTINGS, ...(row?.key === 'app' ? row.value : null) };
}

export async function saveSettings(value: Settings): Promise<void> {
  await db.settings.put({ key: 'app', value });
}

export async function loadSimulationDrafts(): Promise<SimulationDrafts | null> {
  const row = await db.settings.get('simulatorDraft');
  return row?.key === 'simulatorDraft' ? row.value : null;
}

export async function saveSimulationDrafts(value: SimulationDrafts): Promise<void> {
  await saveNow(db.settings, { key: 'simulatorDraft', value });
}

export type PlayerStateSnapshot = Omit<SavedPlayerState, 'key'>;

export async function loadPlayerState(): Promise<PlayerStateSnapshot | null> {
  return (await db.playerState.get('library')) ?? null;
}

export async function savePlayerState(state: PlayerStateSnapshot): Promise<void> {
  await saveNow(db.playerState, { ...state, key: 'library' });
}
