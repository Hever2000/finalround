import type { Cover } from '../db';

export interface CoverScannerDeps {
  listPending(): Promise<string[]>;
  start(trackId: string): Promise<void>;
  getAudio(trackId: string): Promise<Blob | null>;
  extract(audio: Blob): Promise<Cover | null>;
  save(trackId: string, cover: Cover | null): Promise<void>;
  /** Le devuelve el turno a la interfaz entre un tema y otro. */
  pause(): Promise<void>;
}

/**
 * Busca las tapas de los temas que todavía no se revisaron: los recién
 * importados y los que ya estaban antes de que la app guardara tapas. De a uno,
 * y lo pendiente se deduce de la base: si se corta, sigue la próxima vez.
 */
export class CoverScanner {
  private running: Promise<void> | null = null;
  private again = false;

  constructor(private readonly deps: CoverScannerDeps) {}

  /** Llamarlo mientras trabaja no lanza otro: al terminar vuelve a mirar. */
  scan(): Promise<void> {
    this.again = true;
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<void> {
    while (this.again) {
      this.again = false;
      for (const trackId of await this.deps.listPending()) {
        await this.deps.pause();
        await this.deps.start(trackId);
        const audio = await this.deps.getAudio(trackId);
        await this.deps.save(trackId, audio && (await this.deps.extract(audio)));
      }
    }
  }
}
