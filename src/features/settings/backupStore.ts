import { create } from 'zustand';
import { BackupError, createBackup, partBytes, restoreBackup, type BackupFailure, type RestoreSummary } from '@/core/backup';
import { practice } from '@/core/practice';
import { requestPersistence } from '@/core/storage/storage';
import { countUse } from '@/core/usage';

export type BackupState =
  | { step: 'idle' }
  | { step: 'creating' | 'restoring'; done: number; total: number }
  /** `saved`: las partes que ya se guardaron. `skipped`: las canciones que no se pudieron leer. */
  | { step: 'ready'; files: File[]; skipped: string[]; saved: ReadonlySet<File> }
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
    // Lo que sonó hasta recién también tiene que entrar. Sin espacio no se puede guardar,
    // y ahí es cuando más falta hace la copia: queda pendiente para el próximo guardado.
    await practice.save().catch(() => undefined);
    const backup = await createBackup(partBytes(), onProgress);
    countUse('backup');
    return { step: 'ready', ...backup, saved: new Set() };
  });

export const startRestore = (files: readonly File[]): Promise<void> =>
  run('restoring', async (onProgress) => {
    void requestPersistence();
    const summary = await restoreBackup(files, onProgress);
    countUse('restore');
    return { step: 'restored', summary };
  });

export function markSaved(file: File): void {
  const { state } = useBackupStore.getState();
  if (state.step === 'ready') set({ ...state, saved: new Set([...state.saved, file]) });
}

/** Al salir de la pantalla: una copia lista quedaría vieja con el próximo cambio. */
export function dismissBackup(): void {
  if (!isRunning(useBackupStore.getState().state)) set({ step: 'idle' });
}
