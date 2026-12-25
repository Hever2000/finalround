import { create } from 'zustand';
import { BackupError, createBackup, restoreBackup, type BackupFailure, type RestoreSummary } from '@/core/backup';
import { practice } from '@/core/practice';
import { requestPersistence } from '@/core/storage/storage';

export type BackupState =
  | { step: 'idle' }
  | { step: 'creating' | 'restoring'; done: number; total: number }
  | { step: 'ready'; file: File }
  | { step: 'restored'; summary: RestoreSummary }
  | { step: 'failed'; reason: BackupFailure | 'unknown' };

/** Global: sigue aunque se cambie de pantalla. */
export const useBackupStore = create<{ state: BackupState }>(() => ({ state: { step: 'idle' } }));

const set = (state: BackupState) => useBackupStore.setState({ state });
const isRunning = ({ step }: BackupState) => step === 'creating' || step === 'restoring';

export const useBackupRunning = (): boolean => useBackupStore(({ state }) => isRunning(state));

async function run(step: 'creating' | 'restoring', work: (onProgress: (done: number, total: number) => void) => Promise<BackupState>): Promise<void> {
  if (isRunning(useBackupStore.getState().state)) return;
  set({ step, done: 0, total: 0 });
  try {
    set(await work((done, total) => set({ step, done, total })));
  } catch (error) {
    set({ step: 'failed', reason: error instanceof BackupError ? error.reason : 'unknown' });
  }
}

export const startBackup = (): Promise<void> =>
  run('creating', async (onProgress) => {
    // Lo que sonó hasta recién también tiene que entrar.
    await practice.save();
    return { step: 'ready', file: await createBackup(onProgress) };
  });

export const startRestore = (file: File): Promise<void> =>
  run('restoring', async (onProgress) => {
    void requestPersistence();
    return { step: 'restored', summary: await restoreBackup(file, onProgress) };
  });

/** Al salir de la pantalla: una copia lista quedaría vieja con el próximo cambio. */
export function dismissBackup(): void {
  if (!isRunning(useBackupStore.getState().state)) set({ step: 'idle' });
}
