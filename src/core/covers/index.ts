import { getAudioBlob, listPendingCovers, saveCover, startCover } from '../db';
import { CoverScanner } from './CoverScanner';
import { extractCover, loadTagReader } from './extractCover';

export { squareImage } from './extractCover';

const PAUSE_MS = 60;

const scanner = new CoverScanner({
  listPending: listPendingCovers,
  // Antes de anotar el intento: si no se puede descargar, la culpa no es de la canción.
  start: async (trackId) => {
    await loadTagReader();
    await startCover(trackId);
  },
  getAudio: getAudioBlob,
  extract: extractCover,
  save: saveCover,
  pause: () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS)),
});

/** Busca en segundo plano las tapas que falten. Un fallo del almacenamiento la corta; sigue al reabrir. */
export function scanCovers(): void {
  void scanner.scan().catch(() => undefined);
}
