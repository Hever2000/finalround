/** Salida de audio del modo en vivo. La real es `StretchOutput`; las pruebas usan un doble. */
export interface LiveOutput {
  /** iOS ya dejó sonar al contexto, gracias a un toque. */
  readonly unlocked: boolean;
  /** Debe llamarse dentro de un toque. Avisa cuando el contexto llegó a correr. */
  unlock(onUnlocked: () => void): void;
  /** Decodifica el tema y lo deja listo. `false` si falló o si otro lo reemplazó. */
  load(blob: Blob): Promise<boolean>;
  /** Libera el audio decodificado. */
  unload(): void;
  /** Pone en marcha el contexto, todavía en silencio. `false` si no llega a avanzar. */
  start(): Promise<boolean>;
  /** Suena desde `position`, el punto que se oye ahora. Devuelve en cuántos ms está a pleno volumen. */
  play(position: number, rate: number): number;
  setRate(rate: number): void;
  seek(position: number): void;
  /** Punto del tema que se está oyendo, en segundos. */
  position(): number;
  setVolume(volume: number): void;
  /** Se calla y suspende el contexto. `now` no espera el fundido: la página puede congelarse. */
  silence(now: boolean): void;
  /** Tira el contexto. Hace falta otro toque para habilitar uno nuevo. */
  discard(): void;
  /** Dejó de sonar sin que se lo pidieran: una llamada, otra app, un error. */
  onStopped: (() => void) | null;
}
