import { create } from 'zustand';
import { importTracks, type ImportResult, type ImportTarget } from '@/core/import';
import { requestPersistence } from '@/core/storage/storage';
import { countUse } from '@/core/usage';

interface ImportState {
  /** Destino preseleccionado del panel abierto; `null` si está cerrado. */
  target: ImportTarget | null;
  running: boolean;
  total: number;
  results: ImportResult[];
}

const INITIAL: ImportState = { target: null, running: false, total: 0, results: [] };

/** Global: la importación sigue aunque se cambie de pantalla. */
export const useImportStore = create<ImportState>(() => INITIAL);

export function openImport(target: Partial<ImportTarget> = {}): void {
  if (useImportStore.getState().running) return;
  useImportStore.setState({ ...INITIAL, target: { danceId: null, collectionId: null, ...target } });
}

export function setImportTarget(target: ImportTarget): void {
  useImportStore.setState({ target });
}

export function closeImport(): void {
  if (!useImportStore.getState().running) useImportStore.setState(INITIAL);
}

export async function runImport(files: readonly File[]): Promise<void> {
  const { target, running } = useImportStore.getState();
  if (!target || running || files.length === 0) return;
  useImportStore.setState({ running: true, total: files.length, results: [] });
  void requestPersistence();
  try {
    const results = await importTracks(files, target, (result) =>
      useImportStore.setState((state) => ({ results: [...state.results, result] })),
    );
    if (results.some(({ status }) => status === 'imported')) countUse('import');
  } finally {
    useImportStore.setState({ running: false });
  }
}
