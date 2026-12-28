import type { SoundContent } from '@/domain/soundContent';
import { setAudioSessionType } from './audioSession';
import type { LivePlayback } from './live/LivePlayback';
import { MediaSessionBridge } from './mediaSession';
import { silentWav } from './silentWav';
import type {
  AudioEngine,
  AudioSession,
  AudioSource,
  LoadOptions,
  NowPlaying,
  PlaybackFailure,
  PlaybackMonitor,
  PlaybackSnapshot,
  SessionCallbacks,
  SessionOwner,
} from './types';

interface SessionEntry {
  session: AudioSession;
  callbacks: SessionCallbacks;
}

const HAVE_METADATA = 1;
const HAVE_FUTURE_DATA = 3;

const IDLE: PlaybackSnapshot = { status: 'idle', currentTime: 0, duration: 0 };

/**
 * Único dueño del `<audio>` de la app. El elemento nunca se conecta a un
 * AudioContext: iOS silencia Web Audio con la pantalla bloqueada. `live` suena
 * en paralelo, solo mientras la persona cambia la velocidad con la app a la vista.
 */
export class HtmlAudioEngine implements AudioEngine {
  readonly volumeAdjustable: boolean;

  /** La última es la activa; las anteriores esperan para recuperar el elemento. */
  private readonly sessions: SessionEntry[] = [];
  private readonly playingListeners = new Set<(playing: boolean) => void>();
  private readonly ownerListeners = new Set<() => void>();
  private readonly pendingRevocations = new Set<string>();
  private readonly media = new MediaSessionBridge();
  /** El archivo detrás de cada URL viva, para decodificarlo en el modo en vivo. */
  private readonly blobs = new Map<string, Blob>();
  private currentUrl: string | null = null;
  private pendingSeek: number | null = null;
  private failureReported = false;
  private unlocked = false;
  private priming = false;
  private rate = 1;
  private lastPlaying = false;
  private monitor: PlaybackMonitor | null = null;
  /** La que se oye en el modo en vivo. */
  private liveRate = 1;

  constructor(
    private readonly audio: HTMLAudioElement,
    private readonly live: LivePlayback | null = null,
  ) {
    audio.preload = 'auto';
    this.volumeAdjustable = detectVolumeControl(audio);
    preservePitch(audio);
    for (const event of ['play', 'playing', 'waiting', 'durationchange', 'seeked'] as const) {
      audio.addEventListener(event, () => this.emitChange());
    }
    // Al terminar un tema llegan un `timeupdate` y un `pause` antes de `ended`: no es una pausa.
    audio.addEventListener('timeupdate', () => {
      if (!audio.ended) this.emitChange();
    });
    audio.addEventListener('pause', () => {
      if (audio.ended) return;
      // También las pausas del sistema: una llamada, los auriculares.
      this.live?.leave('paused');
      this.emitChange();
    });
    audio.addEventListener('loadedmetadata', () => this.applyPendingSeek());
    audio.addEventListener('ended', () => this.handleEnded());
    audio.addEventListener('error', () => {
      if (audio.error) this.reportFailure('unplayable');
    });
    // iPhone: suena aunque el teléfono esté en silencio.
    setAudioSessionType('playback');
  }

  acquire(owner: SessionOwner, callbacks: SessionCallbacks): AudioSession {
    const previous = this.top;
    if (previous) {
      const snapshot = this.snapshot();
      this.detach();
      previous.callbacks.onSuspend?.(snapshot);
    }
    const session = this.createSession(owner);
    this.sessions.push({ session, callbacks });
    this.bindMediaActions();
    this.ownerListeners.forEach((listener) => listener());
    return session;
  }

  get activeOwner(): SessionOwner | null {
    return this.top?.session.owner ?? null;
  }

  onOwnerChange(listener: () => void): () => void {
    this.ownerListeners.add(listener);
    return () => this.ownerListeners.delete(listener);
  }

  setMonitor(monitor: PlaybackMonitor): void {
    this.monitor = monitor;
  }

  createSource(blob: Blob, content: SoundContent | null = null): AudioSource {
    const url = URL.createObjectURL(blob);
    this.blobs.set(url, blob);
    let disposed = false;
    return {
      url,
      content,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        if (url === this.currentUrl) this.pendingRevocations.add(url);
        else this.revoke(url);
      },
    };
  }

  pauseActive(): void {
    this.top?.session.pause();
  }

  isPlaying(): boolean {
    return this.lastPlaying;
  }

  onPlayingChange(listener: (playing: boolean) => void): () => void {
    this.playingListeners.add(listener);
    return () => this.playingListeners.delete(listener);
  }

  setVolume(volume: number): void {
    if (!this.volumeAdjustable) return;
    this.audio.volume = Math.max(0, Math.min(1, volume));
    this.live?.setVolume(this.audio.volume);
  }

  private get top(): SessionEntry | undefined {
    return this.sessions.at(-1);
  }

  private createSession(owner: SessionOwner): AudioSession {
    const isActive = () => this.top?.session === session;
    const whenActive =
      <Args extends unknown[]>(action: (...args: Args) => void) =>
      (...args: Args) => {
        if (isActive()) action(...args);
      };
    const session: AudioSession = {
      owner,
      get active() {
        return isActive();
      },
      prime: whenActive(() => this.prime()),
      load: whenActive((source: AudioSource, options?: LoadOptions) => this.load(source, options)),
      clear: whenActive(() => this.detach()),
      play: whenActive(() => this.play()),
      pause: whenActive(() => this.pause()),
      seek: whenActive((seconds: number) => this.seek(seconds)),
      prepareLive: (wanted: boolean) => this.live?.setWanted(wanted),
      slideRate: whenActive((rate: number) => this.slideRate(rate)),
      setRate: whenActive((rate: number) => this.setRate(rate)),
      setNowPlaying: whenActive((info: NowPlaying | null) => this.media.setNowPlaying(info)),
      release: () => this.release(session),
    };
    return session;
  }

  private release(session: AudioSession): void {
    const index = this.sessions.findIndex((entry) => entry.session === session);
    if (index === -1) return;
    const wasActive = index === this.sessions.length - 1;
    if (wasActive) this.detach();
    this.sessions.splice(index, 1);
    if (!wasActive) return;
    this.bindMediaActions();
    this.top?.callbacks.onResume?.();
    this.ownerListeners.forEach((listener) => listener());
  }

  private bindMediaActions(): void {
    const entry = this.top;
    this.media.setHandlers(
      entry
        ? {
            play: () => entry.session.play(),
            pause: () => entry.session.pause(),
            seekTo: (seconds) => entry.session.seek(seconds),
            previous: entry.callbacks.onPrevious && (() => entry.callbacks.onPrevious?.()),
            next: entry.callbacks.onNext && (() => entry.callbacks.onNext?.()),
          }
        : null,
    );
  }

  private prime(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.priming = true;
    this.audio.src = silentWav();
    // Se interrumpe a propósito cuando llega la fuente real.
    void this.audio.play()?.catch(() => undefined);
  }

  private load(source: AudioSource, { startAt = 0, autoplay = false }: LoadOptions = {}): void {
    // Todavía está lo anterior: cuenta hasta el último instante.
    this.measure();
    this.priming = false;
    this.failureReported = false;
    this.currentUrl = source.url;
    // Una final se oye como se preparó: ahí la velocidad no se toca.
    const fixed = this.top?.session.owner === 'simulation' || source.content?.isFinal;
    this.live?.setSource(fixed ? null : (this.blobs.get(source.url) ?? null));
    this.pendingSeek = startAt > 0 ? startAt : null;
    // Al cambiar `src`, el navegador repone playbackRate a este valor.
    this.audio.defaultPlaybackRate = this.rate;
    this.audio.src = source.url;
    const owner = this.top?.session.owner;
    if (owner) this.monitor?.load(owner, source, startAt);
    this.setRate(this.rate);
    this.revokePending();
    if (autoplay) this.play();
    this.emitChange();
  }

  private play(): void {
    if (!this.currentUrl) return;
    const url = this.currentUrl;
    this.unlocked = true;
    this.audio.play()?.catch((error: unknown) => {
      if (url !== this.currentUrl) return;
      const name = error instanceof Error || error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError') {
        this.unlocked = false;
        this.top?.callbacks.onError?.('blocked');
        this.emitChange();
      } else if (name === 'NotSupportedError') {
        this.reportFailure('unplayable');
      }
    });
  }

  private pause(): void {
    this.audio.pause();
    // El evento `pause` llega más tarde, y lo que está en vivo seguiría sonando.
    this.live?.leave('paused');
    this.measure();
  }

  private seek(seconds: number): void {
    if (!this.currentUrl) return;
    const target = Math.max(0, seconds);
    this.measure();
    if (this.audio.readyState < HAVE_METADATA) {
      this.pendingSeek = target;
    } else {
      const position = Math.min(target, this.duration);
      if (!this.live?.seek(position)) this.audio.currentTime = position;
    }
    this.monitor?.seek(target);
    this.emitChange();
    this.publishPosition();
  }

  private slideRate(rate: number): void {
    if (this.live?.slide(rate)) this.liveRate = rate;
    this.measure();
  }

  /**
   * Solo escribe si cambia: en WebKit cada escritura, aunque repita el valor,
   * llega al reproductor del sistema y corta el sonido un instante.
   */
  private setRate(rate: number): void {
    this.rate = rate;
    // En vivo, el elemento está mudo y toma la velocidad sin que se oiga el corte.
    if (this.live?.settle(rate)) this.liveRate = rate;
    else if (this.audio.playbackRate !== rate) this.audio.playbackRate = rate;
    this.measure();
    this.publishPosition();
  }

  private applyPendingSeek(): void {
    if (this.priming) return;
    if (this.pendingSeek !== null) {
      this.audio.currentTime = Math.min(this.pendingSeek, this.duration);
      this.pendingSeek = null;
    }
    this.emitChange();
    this.publishPosition();
  }

  private handleEnded(): void {
    if (this.priming || !this.audio.ended) return;
    // Antes de encadenar: el tema siguiente tiene que arrancar en el elemento, audible.
    this.live?.leave('track');
    // Elegida mientras entraba el modo en vivo, no llegó al elemento. Terminado, el corte no se oye.
    if (this.live && this.liveRate === this.rate && this.audio.playbackRate !== this.rate) this.audio.playbackRate = this.rate;
    this.monitor?.end(this.duration);
    this.top?.callbacks.onEnded?.();
    this.emitChange();
  }

  private reportFailure(failure: PlaybackFailure): void {
    // `error` y el rechazo de play() llegan los dos por el mismo archivo.
    if (this.priming || !this.currentUrl || this.failureReported) return;
    this.failureReported = true;
    this.top?.callbacks.onError?.(failure);
    this.emitChange();
  }

  /** Vacía el elemento, sin destruirlo: conserva el permiso de reproducción. */
  private detach(): void {
    this.measure();
    this.monitor?.unload();
    this.live?.setSource(null);
    this.audio.pause();
    this.currentUrl = null;
    this.pendingSeek = null;
    this.priming = false;
    this.audio.removeAttribute('src');
    this.audio.load();
    this.revokePending();
    this.media.setNowPlaying(null);
    this.emitPlaying(false);
    this.media.setStatus('idle');
  }

  private revokePending(): void {
    for (const url of this.pendingRevocations) {
      if (url === this.currentUrl) continue;
      this.revoke(url);
      this.pendingRevocations.delete(url);
    }
  }

  private revoke(url: string): void {
    this.blobs.delete(url);
    URL.revokeObjectURL(url);
  }

  /** Lo que se oye, venga del elemento o del modo en vivo. */
  private get position(): number {
    if (this.pendingSeek !== null) return this.pendingSeek;
    return this.live?.active ? this.live.position() : this.audio.currentTime;
  }

  private get duration(): number {
    return Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
  }

  private snapshot(): PlaybackSnapshot {
    if (!this.currentUrl) return IDLE;
    const { audio } = this;
    const sounding = !audio.paused && !audio.ended;
    // En vivo, el elemento puede estar buscando sin que se note.
    const ready = this.live?.active || audio.readyState >= HAVE_FUTURE_DATA;
    return {
      status: sounding ? (ready ? 'playing' : 'loading') : 'paused',
      currentTime: this.position,
      duration: this.duration,
    };
  }

  private emitChange(): void {
    if (this.priming) return;
    this.measure();
    const snapshot = this.snapshot();
    const playing = snapshot.status === 'playing' || snapshot.status === 'loading';
    if (playing !== this.lastPlaying) this.publishPosition();
    this.media.setStatus(playing ? 'playing' : snapshot.status);
    this.emitPlaying(playing);
    this.top?.callbacks.onChange?.(snapshot);
  }

  /** Al terminar, la posición ya es la del final: de eso se ocupa `handleEnded`. */
  private measure(): void {
    const { audio } = this;
    if (this.priming || !this.currentUrl || audio.ended) return;
    this.monitor?.update(this.position, !audio.paused, this.live?.active ? this.liveRate : audio.playbackRate);
  }

  private emitPlaying(playing: boolean): void {
    if (playing === this.lastPlaying) return;
    this.lastPlaying = playing;
    for (const listener of this.playingListeners) listener(playing);
  }

  private publishPosition(): void {
    this.media.setPosition(this.position, this.duration, this.rate);
  }
}

function detectVolumeControl(audio: HTMLAudioElement): boolean {
  const original = audio.volume;
  audio.volume = 0.5;
  const adjustable = audio.volume === 0.5;
  audio.volume = original;
  return adjustable;
}

function preservePitch(audio: HTMLAudioElement): void {
  const prefixed = audio as HTMLAudioElement & { webkitPreservesPitch?: boolean };
  audio.preservesPitch = true;
  if ('webkitPreservesPitch' in prefixed) prefixed.webkitPreservesPitch = true;
}
