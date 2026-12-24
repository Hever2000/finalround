import type { LiveOutput } from './types';

/** Un tema más largo ocuparía demasiada memoria decodificado: unos 10 MB por minuto. */
export const MAX_LIVE_SEC = 12 * 60;
const TICK_MS = 250;
/** Diferencia tolerada entre el elemento mudo y lo que se oye. */
const DRIFT_SETTLED_SEC = 0.05;
const DRIFT_DRAGGING_SEC = 0.5;
/** Cerca del final hay que llegar juntos: el `ended` del elemento pasa al tema siguiente. */
const ENDING_SEC = 3;
const DRIFT_ENDING_SEC = 0.1;
const SYNC_EVERY_MS = 1000;
const SYNC_AT_MOST_MS = 8000;
/** Al volver al elemento, un salto menor que esto molesta menos que la pausa de una búsqueda. */
const HANDBACK_JUMP_SEC = 0.12;
/** Adelanto máximo al buscar, para compensar lo que tarda la búsqueda. */
const MAX_LEAD_SEC = 0.5;

export type LeaveReason = 'hidden' | 'paused' | 'track' | 'stopped';

/**
 * Modo en vivo: al tocar la velocidad, el sonido pasa a Web Audio, donde se
 * puede cambiar sin cortes. El `<audio>` sigue corriendo mudo, para retomar en
 * el acto si hace falta: con la pantalla bloqueada solo él es confiable.
 *
 * Regla: pase lo que pase, fuera del modo en vivo el elemento no está mudo.
 */
export class LivePlayback {
  private phase: 'off' | 'entering' | 'live' = 'off';
  /** Invalida una entrada en curso. */
  private token = 0;
  private wanted = false;
  private blob: Blob | null = null;
  /** El tema que la salida tiene, o está decodificando. */
  private loading: Blob | null = null;
  private ready = false;
  private rate = 1;
  /** La persona ya eligió: el elemento puede tomar la velocidad. */
  private settled = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastSync = 0;
  private syncEvery = SYNC_EVERY_MS;
  private lead = 0;
  private lastPosition = -1;

  constructor(
    private readonly audio: HTMLAudioElement,
    private readonly output: LiveOutput,
  ) {
    output.onStopped = () => this.leave('stopped');
    audio.addEventListener('loadedmetadata', () => this.prepare());
    // iOS solo habilita Web Audio al terminar un toque: ni al apoyar el dedo ni al arrastrar.
    for (const event of ['click', 'touchend']) document.addEventListener(event, () => this.unlock());
    document.addEventListener('visibilitychange', () => (this.hidden ? this.hide() : this.prepare()));
    globalThis.addEventListener?.('pagehide', () => this.hide());
  }

  get active(): boolean {
    return this.phase === 'live';
  }

  /** La persona está donde puede cambiar la velocidad: conviene tener el tema listo. */
  setWanted(wanted: boolean): void {
    this.wanted = wanted;
    if (wanted) this.prepare();
    else if (this.phase === 'off') this.unload();
  }

  /** Va a cargarse otro tema, o ninguno. */
  setSource(blob: Blob | null): void {
    this.leave('track');
    this.unload();
    this.blob = blob;
  }

  /** Cada paso del control. `false` si no se puede en vivo. */
  slide(rate: number): boolean {
    this.rate = rate;
    this.settled = false;
    if (this.phase === 'live') this.output.setRate(rate);
    else if (this.phase === 'off') {
      if (!this.ready || !this.output.unlocked || this.hidden || !this.sounding) return false;
      void this.enter();
    }
    return true;
  }

  /** Velocidad definitiva. `false` si le toca al elemento. */
  settle(rate: number): boolean {
    if (this.phase === 'off') return false;
    this.slide(rate);
    this.settled = true;
    this.syncEvery = SYNC_EVERY_MS;
    if (this.phase === 'live') this.sync();
    return true;
  }

  position(): number {
    return this.clamp(this.output.position());
  }

  /** `false` si alcanza con mover el elemento. */
  seek(seconds: number): boolean {
    // A mitad de la entrada, la salida arrancaría en el punto viejo.
    if (this.phase === 'entering') this.leave('stopped');
    if (this.phase === 'off') return false;
    this.output.seek(seconds);
    this.sync(seconds);
    return true;
  }

  setVolume(volume: number): void {
    this.output.setVolume(volume);
  }

  leave(reason: LeaveReason): void {
    if (this.phase === 'off') return;
    const { audio, output } = this;
    const wasLive = this.phase === 'live';
    const position = this.position();
    this.phase = 'off';
    this.token += 1;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    // Si no llegó a entrar y la persona sigue eligiendo, la velocidad se escribe recién al final.
    const choosing = !wasLive && reason === 'stopped' && !this.settled;
    if (reason !== 'track' && !choosing) {
      if (audio.playbackRate !== this.rate) audio.playbackRate = this.rate;
      const jump = Math.abs(audio.currentTime - position);
      if (wasLive && !audio.ended && (audio.paused || jump > HANDBACK_JUMP_SEC)) audio.currentTime = position;
    }
    audio.muted = false;
    // Primero suena el elemento y después calla la salida: mejor un instante de más que un hueco.
    output.silence(reason === 'hidden');
    // Una pausa llega siempre por 'paused': acá el sistema lo frenó por estar mudo.
    if (wasLive && reason === 'hidden' && audio.paused && !audio.ended) void audio.play()?.catch(() => undefined);
    if (!this.wanted) this.unload();
  }

  private get hidden(): boolean {
    return document.visibilityState === 'hidden';
  }

  private get sounding(): boolean {
    return !this.audio.paused && !this.audio.ended;
  }

  private hide(): void {
    this.leave('hidden');
    // En segundo plano, iOS cierra primero lo que más memoria ocupa.
    this.unload();
    // Al volver, el contexto viejo puede decir que corre y estar mudo (WebKit 291892): no hay forma de notarlo.
    this.output.discard();
  }

  private unlock(): void {
    // Sin música no hace falta un contexto.
    if (this.blob && (this.wanted || this.sounding)) this.output.unlock(() => this.prepare());
  }

  private prepare(): void {
    const { audio, blob } = this;
    if (!this.wanted || !blob || blob === this.loading || this.hidden || !this.output.unlocked) return;
    // Sin metadatos la duración es NaN y tampoco pasa.
    if (!(audio.duration <= MAX_LIVE_SEC)) return;
    this.loading = blob;
    void this.output.load(blob).then((loaded) => {
      if (this.loading === blob) this.ready = loaded;
    });
  }

  private unload(): void {
    if (!this.loading) return;
    this.loading = null;
    this.ready = false;
    this.output.unload();
  }

  private async enter(): Promise<void> {
    const token = ++this.token;
    this.phase = 'entering';
    const { audio, output } = this;
    const started = await output.start();
    if (token !== this.token) return;
    if (!started || !this.sounding) {
      this.leave('stopped');
      return;
    }
    const delay = output.play(audio.currentTime, audio.playbackRate);
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (token !== this.token) return;
    this.phase = 'live';
    audio.muted = true;
    output.setRate(this.rate);
    this.lastSync = performance.now();
    if (this.settled) this.sync();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  /** Mudo, el elemento puede cortarse sin que se note. */
  private sync(position = this.position()): void {
    const { audio } = this;
    if (audio.ended) return;
    if (audio.playbackRate !== this.rate) audio.playbackRate = this.rate;
    audio.currentTime = this.clamp(position + this.lead * this.rate);
    this.lastSync = performance.now();
  }

  private tick(): void {
    const { audio } = this;
    const position = this.position();
    const remaining = audio.duration - position;
    // El contexto dice que corre, pero no avanza: no se está oyendo nada.
    if (position === this.lastPosition && remaining > 0) {
      this.leave('stopped');
      return;
    }
    this.lastPosition = position;
    if (audio.ended || audio.seeking) return;
    const drift = audio.currentTime - position;
    const ending = remaining < ENDING_SEC * this.rate;
    const tolerated = ending ? DRIFT_ENDING_SEC : this.settled ? DRIFT_SETTLED_SEC : DRIFT_DRAGGING_SEC;
    // El tema ya se oyó entero: que el elemento termine y siga la cola.
    const over = remaining <= 0;
    if (!over && (Math.abs(drift) <= tolerated || performance.now() - this.lastSync < (ending ? SYNC_EVERY_MS / 2 : this.syncEvery))) return;
    if (this.settled) {
      // Lo que quedó atrás tras la búsqueda anterior es lo que tardó en hacerla.
      this.lead = Math.max(0, Math.min(MAX_LEAD_SEC, this.lead - drift / this.rate));
      this.syncEvery = Math.min(SYNC_AT_MOST_MS, this.syncEvery * 2);
    }
    this.sync(position);
  }

  private clamp(seconds: number): number {
    const { duration } = this.audio;
    return Math.max(0, Number.isFinite(duration) ? Math.min(seconds, duration) : seconds);
  }
}
