import { createStore, type StoreApi } from 'zustand/vanilla';
import { danceArtwork, type AudioEngine, type AudioSession, type AudioSource, type PlaybackFailure, type PlaybackSnapshot } from '@/core/audio';
import type { PlayerStateSnapshot } from '@/core/db';
import { createId } from '@/core/id';
import { countUse } from '@/core/usage';
import { AUDIO_FORMATS, formatOfMime, isUniversal } from '@/domain/audioFormat';
import type { FolderOrigin } from '@/domain/folder';
import {
  EMPTY_QUEUE,
  appendItems,
  clearQueue,
  currentItem,
  cycleRepeat,
  goTo,
  insertNext,
  isSameSong,
  moveItem,
  nextIndex,
  previousIndex,
  removeItems,
  replaceItems,
  setShuffle,
  type AdvanceReason,
  type QueueItem,
  type QueueState,
} from '@/domain/queue';
import { RATE_SETTLE_MS, toRate } from '@/domain/playbackRate';
import { songContent } from '@/domain/soundContent';
import type { Track } from '@/domain/track';

/** Pasado este punto, "anterior" vuelve al comienzo del tema. */
const RESTART_THRESHOLD_SEC = 3;
const SAVE_INTERVAL_MS = 5000;

export type PlayerNotice =
  | { kind: 'missing' | 'unplayable'; title: string }
  /** Uno que otros navegadores abren y este quizás no: pasa al restaurar la copia de otro teléfono. */
  | { kind: 'unplayableFormat'; title: string; format: string }
  | { kind: 'blocked' | 'allFailed' | 'busy' | 'busyRoutine' };

export interface PlayerState extends PlaybackSnapshot {
  queue: QueueState;
  rate: number;
  volume: number;
  notice: PlayerNotice | null;
}

export interface PlayerDeps {
  engine: AudioEngine;
  getTrack(id: string): Promise<Track | undefined>;
  getBlob(id: string): Promise<Blob | null>;
  getCover(id: string): Promise<Blob | null>;
  /** Carpeta propia a la que suma, según desde dónde se puso. */
  getOrigin(track: Track, playlistId?: string): Promise<FolderOrigin | undefined>;
  loadState(): Promise<PlayerStateSnapshot | null>;
  saveState(state: PlayerStateSnapshot): Promise<void>;
}

interface LoadedTrack {
  trackId: string;
  playlistId: string | undefined;
  track: Track;
  source: AudioSource;
  /** Tapa para los controles del sistema. */
  coverUrl: string | null;
}

/**
 * Reproductor de la biblioteca. Único que escribe su store. Mantiene cargado
 * por adelantado el tema siguiente para encadenarlo dentro de `ended`.
 */
export class PlayerController {
  readonly store: StoreApi<PlayerState>;
  private readonly session: AudioSession;
  private current: LoadedTrack | null = null;
  private upcoming: LoadedTrack | null = null;
  /** Invalida cargas viejas cuando la persona cambia de tema antes de que terminen. */
  private loadToken = 0;
  private prepareToken = 0;
  private loadingTrack = false;
  private wantsToPlay = false;
  private consecutiveFailures = 0;
  private lastSave = 0;
  private rateTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly deps: PlayerDeps) {
    this.store = createStore<PlayerState>(() => ({
      status: 'idle',
      currentTime: 0,
      duration: 0,
      queue: EMPTY_QUEUE,
      rate: 1,
      volume: 1,
      notice: null,
    }));
    this.session = deps.engine.acquire('library', {
      onChange: (snapshot) => this.handleChange(snapshot),
      // Mientras se lee el tema elegido, lo que le pase al anterior ya no importa.
      onEnded: () => {
        if (!this.loadingTrack) this.advance('ended');
      },
      onError: (failure) => {
        if (!this.loadingTrack) this.handleFailure(failure);
      },
      onSuspend: (snapshot) => this.handleSuspend(snapshot),
      onResume: () => this.handleResume(),
      onPrevious: () => this.previous(),
      onNext: () => this.next(),
    });
  }

  get volumeAdjustable(): boolean {
    return this.deps.engine.volumeAdjustable;
  }

  private get state(): PlayerState {
    return this.store.getState();
  }

  // --- Reproducción ---

  /** `playlistId`: la playlist propia que se está viendo, para que su carpeta reciba el tiempo. */
  playTracks(trackIds: readonly string[], startIndex = 0, options: { shuffle?: boolean; playlistId?: string } = {}): void {
    if (trackIds.length === 0 || !this.ensureAvailable()) return;
    const start = options.shuffle ? Math.floor(Math.random() * trackIds.length) : startIndex;
    let queue = replaceItems(this.state.queue, toItems(trackIds, options.playlistId), start);
    if (options.shuffle) queue = setShuffle(queue, true);
    this.consecutiveFailures = 0;
    this.commitQueue(queue);
    this.loadCurrent({ autoplay: true });
  }

  playQueueItem(itemId: string): void {
    const index = this.state.queue.items.findIndex((item) => item.id === itemId);
    if (index === -1 || !this.ensureAvailable()) return;
    this.jumpTo(index);
  }

  toggle(): void {
    if (this.state.status === 'playing' || this.state.status === 'loading') this.pause();
    else this.play();
  }

  play(): void {
    if (!this.ensureAvailable() || !currentItem(this.state.queue)) return;
    this.consecutiveFailures = 0;
    this.store.setState({ notice: null });
    if (!this.current) {
      this.loadCurrent({ autoplay: true, startAt: this.state.currentTime });
      return;
    }
    this.wantsToPlay = true;
    this.commitRate();
    this.session.play();
  }

  pause(): void {
    this.wantsToPlay = false;
    this.session.pause();
    this.save();
  }

  next(): void {
    if (!this.ensureAvailable()) return;
    this.consecutiveFailures = 0;
    if (nextIndex(this.state.queue, 'skip') !== -1) this.advance('skip');
  }

  previous(): void {
    if (!this.ensureAvailable()) return;
    this.consecutiveFailures = 0;
    const index = previousIndex(this.state.queue);
    if (this.state.currentTime > RESTART_THRESHOLD_SEC || index === -1) this.seek(0);
    else this.jumpTo(index);
  }

  seek(seconds: number): void {
    if (this.current) this.session.seek(seconds);
    else this.store.setState({ currentTime: Math.max(0, seconds) });
    this.save();
  }

  /**
   * Con el tema preparado, cada paso se oye al instante. Si no, el audio cambia
   * una sola vez, cuando la persona termina de elegir: en iOS cada cambio de
   * velocidad del elemento corta el sonido (WebKit 163433).
   */
  setRate(rate: number): void {
    this.store.setState({ rate: toRate(rate) });
    countUse('speed', { oncePerOpen: true });
    this.session.slideRate(this.state.rate);
    this.cancelRateTimer();
    this.rateTimer = setTimeout(() => this.commitRate(), RATE_SETTLE_MS);
  }

  /** Aplica ya la velocidad elegida. Si no hay un cambio pendiente, no hace nada. */
  commitRate(): void {
    if (this.rateTimer === null) return;
    this.cancelRateTimer();
    this.session.setRate(this.state.rate);
    this.save();
  }

  /** Mientras el control de velocidad está a la vista. */
  prepareSpeed(visible: boolean): void {
    this.session.prepareLive(visible);
  }

  setVolume(volume: number): void {
    this.deps.engine.setVolume(volume);
    this.store.setState({ volume });
    this.save();
  }

  // --- Cola ---

  cycleRepeat(): void {
    this.setQueue({ ...this.state.queue, repeat: cycleRepeat(this.state.queue.repeat) });
  }

  toggleShuffle(): void {
    this.setQueue(setShuffle(this.state.queue, !this.state.queue.shuffle));
  }

  playNext(trackIds: readonly string[], playlistId?: string): void {
    this.enqueue(toItems(trackIds, playlistId), insertNext);
  }

  addToQueue(trackIds: readonly string[], playlistId?: string): void {
    this.enqueue(toItems(trackIds, playlistId), appendItems);
  }

  moveQueueItem(from: number, to: number): void {
    this.setQueue(moveItem(this.state.queue, from, to));
  }

  removeQueueItem(itemId: string): void {
    this.removeWhere((item) => item.id === itemId);
  }

  /** Para temas eliminados de la biblioteca. */
  forgetTracks(trackIds: readonly string[]): void {
    const removed = new Set(trackIds);
    this.removeWhere((item) => removed.has(item.trackId));
  }

  /** Vuelve a leer los datos de temas editados y los publica si uno está sonando. */
  async refreshTracks(trackIds: readonly string[]): Promise<void> {
    for (const loaded of [this.current, this.upcoming]) {
      if (!loaded || !trackIds.includes(loaded.trackId)) continue;
      const [track, coverUrl] = await Promise.all([this.deps.getTrack(loaded.trackId).catch(() => undefined), this.openCover(loaded.trackId)]);
      const origin = track && (await this.originOf(track, loaded.playlistId));
      const isCurrent = loaded === this.current;
      if (!track || (!isCurrent && loaded !== this.upcoming)) {
        if (coverUrl) URL.revokeObjectURL(coverUrl);
        continue;
      }
      const previousUrl = loaded.coverUrl;
      loaded.track = track;
      // Si le cambiaron el baile mientras suena, desde acá cuenta para el nuevo.
      loaded.source.content = contentOf(track, origin);
      loaded.coverUrl = coverUrl;
      if (isCurrent) this.publish(loaded);
      if (previousUrl) URL.revokeObjectURL(previousUrl);
    }
  }

  /**
   * Cambió una carpeta o una playlist. Igual que con el baile: lo que ya sonó queda
   * donde se practicó, y desde acá cuenta según cómo está ahora la biblioteca.
   */
  async refreshOrigins(): Promise<void> {
    for (const loaded of [this.current, this.upcoming]) {
      if (!loaded) continue;
      const origin = await this.originOf(loaded.track, loaded.playlistId);
      loaded.source.content = contentOf(loaded.track, origin);
    }
  }

  clearQueue(): void {
    this.unload();
    this.setQueue(clearQueue(this.state.queue));
  }

  dismissNotice(): void {
    this.store.setState({ notice: null });
  }

  // --- Persistencia ---

  /** Recupera cola y posición, en pausa. */
  async restore(): Promise<void> {
    const saved = await this.deps.loadState();
    if (!saved) return;
    this.session.setRate(saved.rate);
    this.deps.engine.setVolume(saved.volume);
    this.store.setState({
      queue: saved.queue,
      currentTime: saved.currentTime,
      rate: saved.rate,
      volume: saved.volume,
    });
    if (currentItem(saved.queue)) this.loadCurrent({ autoplay: false, startAt: saved.currentTime });
  }

  save(): void {
    this.lastSave = Date.now();
    const { queue, currentTime, rate, volume } = this.state;
    // Perder un guardado de posición no justifica interrumpir la reproducción.
    void this.deps.saveState({ queue, currentTime, rate, volume }).catch(() => undefined);
  }

  // --- Internos ---

  /** Sin preparar el siguiente: de eso se ocupa la carga que viene después. */
  private commitQueue(queue: QueueState): void {
    this.store.setState({ queue });
    this.save();
  }

  private setQueue(queue: QueueState): void {
    this.commitQueue(queue);
    void this.prepareUpcoming();
  }

  private enqueue(
    items: readonly QueueItem[],
    insert: (queue: QueueState, items: readonly QueueItem[]) => QueueState,
  ): void {
    const wasEmpty = this.state.queue.items.length === 0;
    this.setQueue(insert(this.state.queue, items));
    if (wasEmpty && this.session.active) this.loadCurrent({ autoplay: false });
  }

  private removeWhere(shouldRemove: (item: QueueItem) => boolean): void {
    const before = currentItem(this.state.queue);
    const keepPlaying = this.wantsToPlay;
    const queue = removeItems(this.state.queue, shouldRemove);
    if (queue === this.state.queue) return;
    const after = currentItem(queue);
    if (after?.id === before?.id) {
      this.setQueue(queue);
      return;
    }
    this.commitQueue(queue);
    if (after) this.loadCurrent({ autoplay: keepPlaying });
    else this.unload();
  }

  private jumpTo(index: number): void {
    this.commitQueue(goTo(this.state.queue, index));
    this.loadCurrent({ autoplay: true });
  }

  /** Corre dentro de `ended`: hasta `session.load` no puede haber esperas. */
  private advance(reason: AdvanceReason): void {
    const { queue } = this.state;
    const index = nextIndex(queue, reason);
    if (index === -1) {
      this.finish();
      return;
    }
    if (index === queue.index && this.current) {
      this.session.seek(0);
      this.wantsToPlay = true;
      this.session.play();
      return;
    }
    this.commitQueue(goTo(queue, index));
    this.loadCurrent({ autoplay: true });
  }

  /** Fin de la cola: queda en pausa al comienzo del último tema. */
  private finish(): void {
    this.wantsToPlay = false;
    this.session.pause();
    this.session.seek(0);
    this.save();
  }

  private loadCurrent(options: { autoplay: boolean; startAt?: number }): void {
    const item = currentItem(this.state.queue);
    if (!item) return;
    const token = ++this.loadToken;
    this.wantsToPlay = options.autoplay;
    if (this.upcoming && isSameSong(this.upcoming, item)) {
      const loaded = this.upcoming;
      this.upcoming = null;
      this.begin(loaded, options);
      return;
    }
    if (options.autoplay) this.session.prime();
    this.loadingTrack = true;
    this.store.setState({
      status: options.autoplay ? 'loading' : 'paused',
      currentTime: options.startAt ?? 0,
      duration: 0,
    });
    void this.fetch(item).then((result) => {
      if (token !== this.loadToken) {
        if ('source' in result) discard(result);
        return;
      }
      if ('source' in result) this.begin(result, { ...options, autoplay: this.wantsToPlay });
      else this.handleFailure('missing', result.title);
    });
  }

  private begin(loaded: LoadedTrack, options: { autoplay: boolean; startAt?: number }): void {
    const previous = this.current;
    this.loadingTrack = false;
    this.current = loaded;
    this.publish(loaded);
    // Un cambio de velocidad pendiente entra junto con el tema nuevo.
    this.commitRate();
    this.session.load(loaded.source, options);
    discard(previous);
    void this.prepareUpcoming();
  }

  /** Sin tapa, o si el sistema no puede abrirla, se ve el logo del baile. */
  private publish({ track, coverUrl }: LoadedTrack): void {
    const cover = coverUrl ? [{ src: coverUrl, sizes: '512x512', type: 'image/jpeg' }] : [];
    const { title, artist, album } = track;
    this.session.setNowPlaying({ title, artist, album, artwork: [...cover, danceArtwork(track.danceId)] });
  }

  private async openCover(trackId: string): Promise<string | null> {
    const blob = await this.deps.getCover(trackId).catch(() => null);
    return blob && URL.createObjectURL(blob);
  }

  /** Sin saber la carpeta la canción suena igual: cuenta para su baile y para el total. */
  private originOf(track: Track, playlistId: string | undefined): Promise<FolderOrigin | undefined> {
    return this.deps.getOrigin(track, playlistId).catch(() => undefined);
  }

  private async fetch({ trackId, playlistId }: QueueItem): Promise<LoadedTrack | { title: string }> {
    try {
      const [track, blob] = await Promise.all([this.deps.getTrack(trackId), this.deps.getBlob(trackId)]);
      if (!track || !blob) return { title: track?.title ?? '' };
      const [origin, coverUrl] = await Promise.all([this.originOf(track, playlistId), this.openCover(trackId)]);
      return { trackId, playlistId, track, source: this.deps.engine.createSource(blob, contentOf(track, origin)), coverUrl };
    } catch {
      return { title: '' };
    }
  }

  /** Deja lista la URL del tema que sigue. */
  private async prepareUpcoming(): Promise<void> {
    const token = ++this.prepareToken;
    const { queue } = this.state;
    const index = nextIndex(queue, 'skip');
    const item = index === -1 || index === queue.index ? null : queue.items[index]!;
    if (this.upcoming && item && isSameSong(this.upcoming, item)) return;
    discard(this.upcoming);
    this.upcoming = null;
    if (!item) return;
    const result = await this.fetch(item);
    if (!('source' in result)) return;
    if (token === this.prepareToken) this.upcoming = result;
    else discard(result);
  }

  private handleChange(snapshot: PlaybackSnapshot): void {
    if (this.loadingTrack || !this.current) return;
    // También cuando el toque vino de la pantalla bloqueada.
    if (snapshot.status === 'playing') this.wantsToPlay = true;
    if (snapshot.status === 'playing' && snapshot.currentTime > 0) this.consecutiveFailures = 0;
    // Pausa ajena a la app: llamada entrante, auriculares desconectados.
    if (snapshot.status === 'paused' && this.state.status === 'playing') this.wantsToPlay = false;
    this.store.setState(snapshot);
    if (snapshot.status === 'playing' && Date.now() - this.lastSave > SAVE_INTERVAL_MS) this.save();
  }

  private handleFailure(failure: PlaybackFailure | 'missing', missingTitle = ''): void {
    if (failure === 'blocked') {
      this.wantsToPlay = false;
      this.store.setState({ notice: { kind: 'blocked' } });
      return;
    }
    const track = this.current && !this.loadingTrack ? this.current.track : null;
    const title = track?.title ?? missingTitle;
    const format = track && formatOfMime(track.mime);
    const shouldContinue = this.wantsToPlay;
    this.loadingTrack = false;
    this.session.clear();
    discard(this.current);
    this.current = null;
    this.consecutiveFailures += 1;
    const notice: PlayerNotice =
      failure === 'unplayable' && format && !isUniversal(format)
        ? { kind: 'unplayableFormat', title, format: AUDIO_FORMATS[format].name }
        : { kind: failure, title };
    this.store.setState({ status: 'paused', notice });
    if (!shouldContinue) return;
    // Un intento por elemento: con "repetir todo" y archivos rotos no hay bucle.
    if (this.consecutiveFailures >= this.state.queue.items.length) {
      this.wantsToPlay = false;
      if (this.state.queue.items.length > 1) this.store.setState({ notice: { kind: 'allFailed' } });
      return;
    }
    if (nextIndex(this.state.queue, 'skip') === -1) this.wantsToPlay = false;
    else this.advance('skip');
  }

  private handleSuspend(snapshot: PlaybackSnapshot): void {
    this.loadToken += 1;
    this.loadingTrack = false;
    this.wantsToPlay = false;
    discard(this.current);
    this.current = null;
    if (snapshot.status !== 'idle') this.store.setState({ ...snapshot, status: 'paused' });
    this.save();
  }

  private handleResume(): void {
    // La velocidad es del elemento, y la otra sesión pudo cambiarla.
    this.session.setRate(this.state.rate);
    this.loadCurrent({ autoplay: false, startAt: this.state.currentTime });
  }

  private unload(): void {
    this.loadToken += 1;
    this.loadingTrack = false;
    this.wantsToPlay = false;
    this.session.clear();
    discard(this.current);
    this.current = null;
    this.prepareToken += 1;
    discard(this.upcoming);
    this.upcoming = null;
    this.store.setState({ status: 'idle', currentTime: 0, duration: 0, notice: null });
  }

  private cancelRateTimer(): void {
    if (this.rateTimer !== null) clearTimeout(this.rateTimer);
    this.rateTimer = null;
  }

  private ensureAvailable(): boolean {
    if (this.session.active) return true;
    this.store.setState({ notice: { kind: this.deps.engine.activeOwner === 'routine' ? 'busyRoutine' : 'busy' } });
    return false;
  }
}

function discard(loaded: LoadedTrack | null): void {
  loaded?.source.dispose();
  if (loaded?.coverUrl) URL.revokeObjectURL(loaded.coverUrl);
}

const toItems = (trackIds: readonly string[], playlistId: string | undefined): QueueItem[] =>
  trackIds.map((trackId) => ({ id: createId(), trackId, ...(playlistId !== undefined && { playlistId }) }));

const contentOf = ({ id, title, danceId, durationSec }: Track, folder: FolderOrigin | undefined) =>
  songContent({ trackId: id, title, danceId, folder }, durationSec);
