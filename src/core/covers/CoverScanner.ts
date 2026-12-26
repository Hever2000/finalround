import type { Cover } from '../db';
import { PendingScanner, type PendingScannerDeps } from '../PendingScanner';

export interface CoverScannerDeps extends Omit<PendingScannerDeps, 'check'> {
  start(trackId: string): Promise<void>;
  getAudio(trackId: string): Promise<Blob | null>;
  extract(audio: Blob): Promise<Cover | null>;
  save(trackId: string, cover: Cover | null): Promise<void>;
}

/** Busca las tapas de los temas que todavía no se revisaron. */
export class CoverScanner extends PendingScanner {
  constructor({ start, getAudio, extract, save, ...work }: CoverScannerDeps) {
    super({
      ...work,
      check: async (trackId) => {
        await start(trackId);
        const audio = await getAudio(trackId);
        await save(trackId, audio && (await extract(audio)));
      },
    });
  }
}
