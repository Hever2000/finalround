import type { SoundContent } from '@/domain/soundContent';

export type SessionOwner = 'library' | 'simulation' | 'routine';

export type PlaybackFailure =
  /** El navegador exige un toque antes de sonar. */
  | 'blocked'
  /** El archivo no se puede decodificar. */
  | 'unplayable';

export interface PlaybackSnapshot {
  status: 'idle' | 'loading' | 'playing' | 'paused';
  currentTime: number;
  duration: number;
}

export interface ArtworkImage {
  src: string;
  sizes: string;
  type: string;
}

export interface NowPlaying {
  title: string;
  artist: string;
  album: string;
  /** En orden de preferencia: el sistema usa la primera que puede abrir. */
  artwork: readonly ArtworkImage[];
}

/** Audio listo para asignarse de forma síncrona. Quien la crea debe liberarla. */
export interface AudioSource {
  readonly url: string;
  /** Qué canciones tiene, para el registro de práctica. `null`: no se registra. */
  content: SoundContent | null;
  /** Si todavía está sonando, la URL se revoca recién al reemplazarla. */
  dispose(): void;
}

export interface SessionCallbacks {
  onChange?(snapshot: PlaybackSnapshot): void;
  /**
   * Corre dentro del evento `ended`. Para no cortar la reproducción con la
   * pantalla bloqueada debe llamar a `load()` sin esperar nada asíncrono.
   */
  onEnded?(): void;
  onError?(failure: PlaybackFailure): void;
  /** Otra sesión tomó el elemento. El audio ya está en pausa. */
  onSuspend?(snapshot: PlaybackSnapshot): void;
  /** El elemento volvió, vacío: hay que cargar de nuevo la fuente. */
  onResume?(): void;
  /** Controles de pantalla bloqueada. Sin `previous`/`next`, no se muestran. */
  onPrevious?(): void;
  onNext?(): void;
}

export interface LoadOptions {
  startAt?: number;
  autoplay?: boolean;
}

/** Uso exclusivo del elemento de audio. Inactiva, sus métodos no hacen nada. */
export interface AudioSession {
  readonly owner: SessionOwner;
  readonly active: boolean;
  /**
   * Habilita el elemento dentro del gesto de la persona, cuando la fuente
   * todavía se está leyendo. iOS rechaza un `play()` posterior sin esto.
   */
  prime(): void;
  load(source: AudioSource, options?: LoadOptions): void;
  /** Descarga la fuente actual sin soltar el elemento. */
  clear(): void;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  /**
   * La persona puede estar por cambiar la velocidad, o ya no: deja listo el tema
   * para cambiarla sin cortes. Vale también para los temas que se carguen después.
   */
  prepareLive(wanted: boolean): void;
  /**
   * Un paso de un arrastre. Se oye al instante, sin cortes, si el tema está
   * preparado; si no, no hace nada hasta `setRate`.
   */
  slideRate(rate: number): void;
  /** Velocidad elegida. Sin preparar, en iOS cada cambio corta el sonido un instante. */
  setRate(rate: number): void;
  setNowPlaying(info: NowPlaying | null): void;
  /** Devuelve el elemento a la sesión anterior. */
  release(): void;
}

/**
 * Sigue todo lo que suena, venga de donde venga. Está en el motor, por donde
 * pasa todo el audio: así ninguna reproducción se cuenta dos veces.
 */
export interface PlaybackMonitor {
  load(owner: SessionOwner, source: AudioSource, startAt: number): void;
  /** `position` es lo que se oye en este instante; `sounding` y `rate` valen desde ahora. */
  update(position: number, sounding: boolean, rate: number): void;
  /** Después de un `update` con la posición anterior. */
  seek(position: number): void;
  end(duration: number): void;
  unload(): void;
}

export interface AudioEngine {
  /** Toma el elemento; la sesión activa, si hay, queda suspendida. */
  acquire(owner: SessionOwner, callbacks: SessionCallbacks): AudioSession;
  /** Quién tiene el elemento ahora. */
  readonly activeOwner: SessionOwner | null;
  onOwnerChange(listener: () => void): () => void;
  createSource(blob: Blob, content?: SoundContent | null): AudioSource;
  /** Hay uno solo: el del registro de práctica. */
  setMonitor(monitor: PlaybackMonitor): void;
  /** Pausa lo que esté sonando, sea cual sea la sesión, sin quitarle el elemento. */
  pauseActive(): void;
  isPlaying(): boolean;
  /** Avisa al empezar y al dejar de sonar, sea cual sea la sesión. */
  onPlayingChange(listener: (playing: boolean) => void): () => void;
  /** En iPhone el volumen lo maneja solo el sistema. */
  readonly volumeAdjustable: boolean;
  setVolume(volume: number): void;
}
