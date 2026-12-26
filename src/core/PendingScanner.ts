export interface PendingScannerDeps {
  listPending(): Promise<string[]>;
  check(trackId: string): Promise<void>;
  /** Le devuelve el turno a la interfaz entre un tema y otro. */
  pause(): Promise<void>;
}

/**
 * Recorre en segundo plano los temas a los que les falta algo: los recién
 * importados y los que ya estaban antes de que la app lo guardara. De a uno, y lo
 * pendiente se deduce de la base: si se corta, sigue la próxima vez.
 */
export class PendingScanner {
  private running: Promise<void> | null = null;
  private again = false;

  constructor(private readonly work: PendingScannerDeps) {}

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
      for (const trackId of await this.work.listPending()) {
        await this.work.pause();
        await this.work.check(trackId);
      }
    }
  }
}
