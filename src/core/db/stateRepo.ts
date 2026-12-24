import { DEFAULT_SETTINGS, type Settings } from '@/domain/settings';
import type { SimulationDrafts } from '@/domain/simulation';
import { db, type SavedPlayerState } from './database';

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
  await db.settings.put({ key: 'simulatorDraft', value });
}

export type PlayerStateSnapshot = Omit<SavedPlayerState, 'key'>;

export async function loadPlayerState(): Promise<PlayerStateSnapshot | null> {
  return (await db.playerState.get('library')) ?? null;
}

export async function savePlayerState(state: PlayerStateSnapshot): Promise<void> {
  await db.playerState.put({ ...state, key: 'library' });
}
