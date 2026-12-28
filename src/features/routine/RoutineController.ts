import { createStore, type StoreApi } from 'zustand/vanilla';
import type { AudioEngine, AudioSession, AudioSource, NowPlaying, PlaybackFailure, PlaybackSnapshot } from '@/core/audio';
import {
  RenderError,
  discardQuietly,
  type RenderFailure,
  type RenderProgress,
  type RenderRequest,
  type RenderedSimulation,
} from '@/core/render';
import type { PracticeRecorder, RecordingSummary } from '@/core/practice';
import { countUse } from '@/core/usage';
import { awakeSwitch } from '@/core/wakeLock';
import { RATE_SETTLE_MS, toRate } from '@/domain/playbackRate';
import { routineProblems, type RoutinePlan } from '@/domain/routine';
import {
  MIN_FILL_SEC,
  canFill,
  carryOver,
  cutSong,
  firstItemOf,
  insertSong,
  nextBlockItem,
  otherSong,
  planRun,
  planUpcoming,
  replaceUpcoming,
  routinePosition,
  secondsPerBlock,
  wholeSong,
  type RoutinePosition,
  type RoutineRun,
  type RunItem,
  type SongItem,
} from '@/domain/routineRun';
import { FADE_SEC, type Random } from '@/domain/simulation';
import { SILENCE } from '@/domain/restSound';
import { finalContent, songContent, type SoundContent } from '@/domain/soundContent';
import type { Track } from '@/domain/track';

export type RoutineFailure = RenderFailure | { kind: 'playback' };

export interface RoutineState {
  /** `ready`: el audio está listo, pero el navegador exige un toque para empezar. */
  phase: 'idle' | 'preparing' | 'ready' | 'running' | 'finished' | 'failed';
  /** El de la rutina guardada, si lo es. */
  name: string | null;
  run: RoutineRun;
  /** De la preparación, de 0 a 1. */
  progress: number;
  itemIndex: number;
  currentTime: number;
  /** Tiempo real desde que empezó la actividad. En una final manda `currentTime`. */
  blockElapsedSec: number;
  /** De la actividad en curso: al cambiar vuelve a 1. */
  rate: number;
  playing: boolean;
  /** Algo se preparó en mono por falta de espacio. */
  mono: boolean;
  /** No se pudo leer el sonido elegido para el descanso de una final. */
  restSoundFailed: boolean;
  /** Lo último que no se pudo reproducir y se salteó. */
  skipped: RunItem | null;
  /** Al terminar: todo lo que no se pudo reproducir. */
  unplayed: readonly RunItem[];
  /** Resumen al terminar. */
  workout: RecordingSummary | null;
  /** El entrenamiento terminó, pero no se pudo guardar. */
  saveFailed: boolean;
  failure: RoutineFailure | null;
}

export interface RoutineDeps {
  engine: AudioEngine;
  render(
    request: RenderRequest,
    signal: AbortSignal,
    onProgress: (progress: RenderProgress) => void,
  ): Promise<RenderedSimulation>;
  getBlob(trackId: string): Promise<Blob | null>;
  recorder: Pick<PracticeRecorder, 'startRoutine' | 'routineSec' | 'finishRoutine'>;
  /** Textos de la pantalla bloqueada. */
  describe(position: RoutinePosition, item: RunItem, name: string | null): NowPlaying;
  keepScreenAwake(): () => void;
  random: Random;
  /** Milisegundos. */
  now(): number;
}

const INITIAL: RoutineState = {
  phase: 'idle',
  name: null,
  run: { blocks: [], items: [], blockSec: [] },
  progress: 0,
  itemIndex: 0,
  currentTime: 0,
  blockElapsedSec: 0,
  rate: 1,
  playing: false,
  mono: false,
  restSoundFailed: false,
  skipped: null,
  unplayed: [],
  workout: null,
  saveFailed: false,
  failure: null,
};

/** Diferencia entre la música y el reloj que no vale la pena corregir. */
const TOLERANCE_SEC = 2;
/** Lo que se deja terminar una canción cuando ya se cumplió el tiempo. */
const GRACE_SEC = TOLERANCE_SEC + 1;
/** Cuánto antes del fade se pasa al archivo que lo tiene. */
const SWAP_LEAD_SEC = 3;
/** Cada cuánto se mira el reloj sin música: el audio en pausa no avisa nada. */
const TICK_MS = 500;

export const isRoutineActive = ({ phase }: RoutineState): boolean =>
  phase === 'preparing' || phase === 'ready' || phase === 'running';

/** Lo que hay que grabar antes de empezar: las finales y las canciones que terminan antes. */
function renderRequest(item: RunItem): RenderRequest | null {
  if (item.kind === 'final') return item.plan;
  return item.cut ? { songs: [item.song], fadeSec: FADE_SEC, restSec: 0, restSound: SILENCE } : null;
}

/**
 * Reproduce una rutina completa. Las canciones enteras suenan desde su archivo;
 * las finales y los cortes se graban antes, porque en iPhone el volumen no se
 * puede bajar. Todos los archivos quedan a mano: pasar de uno a otro no espera
 * nada, y así también funciona con la pantalla bloqueada.
 */
export class RoutineController {
  readonly store: StoreApi<RoutineState> = createStore<RoutineState>(() => INITIAL);
  private session: AudioSession | null = null;
  private abort: AbortController | null = null;
  private tracks: readonly Track[] = [];
  private readonly renders = new Map<RunItem, RenderedSimulation>();
  private readonly blobs = new Map<RunItem, Blob>();
  /** Los archivos ya leídos, por canción. */
  private readonly originals = new Map<string, Blob>();
  private readonly sources = new Map<RunItem, AudioSource>();
  private skippedBlocks = false;
  /** Elementos que no se pudieron abrir. */
  private readonly failed = new Set<RunItem>();
  /** Canciones que no se pueden usar para completar. */
  private readonly unusable = new Set<string>();
  /** Instante en que empezó la actividad, según `now`. */
  private blockStart = 0;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private rateTimer: ReturnType<typeof setTimeout> | null = null;
  private speedVisible = false;
  /** El reajuste de canciones en curso. */
  private adjusting: AbortController | null = null;
  /** Diferencia entre música y reloj ya atendida. */
  private settledGap = 0;
  /** La canción actual con su fade, lista para reemplazarla cerca del final. */
  private ending: { from: RunItem; to: SongItem } | null = null;
  /** Se terminó la música antes que el tiempo: espera al reajuste. */
  private waiting: { autoplay: boolean } | null = null;
  private closing = false;
  /** Lo que dura de verdad el archivo que suena, cuando el navegador lo sabe. */
  private fileSec = 0;
  /** El último cambio de canción pedido: si llega otro, el anterior ya no vale. */
  private songRequest: object | null = null;
  private announced = '';
  private readonly setAwake = awakeSwitch(() => this.deps.keepScreenAwake());

  constructor(private readonly deps: RoutineDeps) {}

  private get state(): RoutineState {
    return this.store.getState();
  }

  /**
   * Debe llamarse dentro del toque: iOS habilita el audio en ese momento.
   * No hace nada si la rutina no se puede empezar o si suena una final suelta.
   */
  start(plan: RoutinePlan, name: string | null, tracks: readonly Track[]): void {
    if (isRoutineActive(this.state) || this.deps.engine.activeOwner === 'simulation') return;
    if (routineProblems(plan, tracks).length > 0) return;
    const run = planRun(plan, tracks, this.deps.random);
    this.tracks = tracks;
    this.skippedBlocks = false;
    this.closing = false;
    this.failed.clear();
    this.unusable.clear();
    this.announced = '';
    this.session = this.deps.engine.acquire('routine', {
      onChange: (snapshot) => this.handleChange(snapshot),
      onEnded: () => this.handleEnded(),
      onError: (failure) => this.handleFailure(failure),
      onPrevious: () => this.restartBlock(),
      onNext: () => this.skipBlock(),
    });
    this.session.prime();
    this.session.setRate(1);
    this.store.setState({ ...INITIAL, phase: 'preparing', name, run }, true);
    this.setAwake(true);
    void this.prepare(run);
  }

  /** Antes de que empiece a sonar. Después, lo que corresponde es `finish`. */
  cancel(): void {
    const { phase } = this.state;
    if (phase === 'preparing' || phase === 'ready') this.close(INITIAL);
  }

  /** Termina antes de tiempo y conserva lo entrenado. */
  finish(): void {
    if (this.state.phase !== 'running') return;
    this.skippedBlocks = true;
    this.complete();
  }

  /** Vuelve al comienzo después de terminar o fallar. */
  dismiss(): void {
    if (!isRoutineActive(this.state)) this.store.setState(INITIAL, true);
  }

  /** Pausa la música. Salvo en una final, el tiempo sigue corriendo. */
  toggle(): void {
    if (this.state.playing) {
      this.session?.pause();
      return;
    }
    const { itemIndex } = this.state;
    this.follow();
    // El tiempo se cumplió con la app suspendida: ya empezó lo que sigue.
    if (this.state.itemIndex !== itemIndex) return;
    // La que terminó no se repite: suena la que se está preparando.
    if (this.waiting) this.waiting.autoplay = true;
    else this.session?.play();
  }

  /**
   * Con la canción preparada, cada paso se oye al instante; si no, cambia una
   * vez, al terminar de elegir. Las finales van siempre a su velocidad.
   */
  setRate(rate: number): void {
    if (this.state.phase !== 'running' || this.currentItem()?.kind !== 'song') return;
    this.store.setState({ rate: toRate(rate) });
    countUse('speed', { oncePerOpen: true });
    this.session?.slideRate(this.state.rate);
    this.cancelRateTimer();
    this.rateTimer = setTimeout(() => this.commitRate(), RATE_SETTLE_MS);
  }

  /** Aplica ya la velocidad elegida. Si no hay un cambio pendiente, no hace nada. */
  commitRate(): void {
    if (this.applyRate()) this.follow();
  }

  private applyRate(): boolean {
    if (this.rateTimer === null) return false;
    this.cancelRateTimer();
    this.session?.setRate(this.state.rate);
    return true;
  }

  /** Mientras el control de velocidad está a la vista. */
  prepareSpeed(visible: boolean): void {
    this.speedVisible = visible;
    this.session?.prepareLive(visible);
  }

  /** Lo que faltaba pasa al próximo ritmo. En pausa sigue en pausa. En el último bloque, termina. */
  skipBlock(): void {
    const { phase, itemIndex } = this.state;
    if (phase !== 'running') return;
    const autoplay = this.wantsToPlay;
    // Puede que el tiempo se haya cumplido con la app suspendida: eso no es saltear.
    this.follow();
    if (this.state.phase !== 'running' || this.state.itemIndex !== itemIndex) return;
    this.skippedBlocks = true;
    this.leaveBlock(this.blockLeft(), autoplay);
  }

  restartBlock(): void {
    const { phase, run, itemIndex } = this.state;
    const item = run.items[itemIndex];
    if (phase !== 'running' || !item) return;
    const first = firstItemOf(run, item.block);
    const autoplay = this.wantsToPlay;
    // Ya terminada, volver al comienzo no alcanza para que suene.
    const ended = this.waiting !== null;
    this.enterBlock();
    if (first === itemIndex && !ended) this.session?.seek(0);
    else this.playItem(first, autoplay);
  }

  /**
   * Cambia la canción sin tocar el tiempo de la actividad: lo que sigue se
   * reajusta solo. Sin `trackId`, elige otra al azar. La actual suena hasta que
   * la nueva está leída; en pausa, sigue en pausa.
   *
   * `tracks`: la biblioteca de ahora, que pudo cambiar desde que empezó.
   */
  async changeSong(tracks: readonly Track[], trackId?: string): Promise<void> {
    const item = this.currentItem();
    if (this.state.phase !== 'running' || item?.kind !== 'song') return;
    const request = {};
    this.songRequest = request;
    this.tracks = tracks;
    // Elegirla a mano es darle otra oportunidad.
    if (trackId) this.unusable.delete(trackId);
    for (;;) {
      const { run, itemIndex } = this.state;
      const track = trackId ? tracks.find(({ id }) => id === trackId) : otherSong(run, itemIndex, this.usableTracks(), this.deps.random);
      if (!track) return;
      const blob = this.originals.get(track.id) ?? (await this.deps.getBlob(track.id).catch(() => null));
      // Mientras se leía pudo terminar la actividad, o la rutina.
      if (this.songRequest !== request || this.state.phase !== 'running' || this.currentItem()?.block !== item.block) return;
      if (blob) {
        this.originals.set(track.id, blob);
        this.playInserted(track, blob);
        return;
      }
      this.unusable.add(track.id);
      if (trackId) {
        this.store.setState({ skipped: insertSong(run, itemIndex, track).item });
        return;
      }
    }
  }

  private playInserted(track: Track, blob: Blob): void {
    const { run: previous, itemIndex } = this.state;
    const autoplay = this.wantsToPlay;
    const { run, item } = insertSong(previous, itemIndex, track);
    this.cancelAdjust();
    this.waiting = null;
    this.settledGap = 0;
    this.blobs.set(item, blob);
    this.store.setState({ run, skipped: null });
    previous.items.forEach((old) => this.dropUnused(old));
    this.playItem(itemIndex + 1, autoplay);
  }

  dismissSkipped(): void {
    this.store.setState({ skipped: null });
  }

  private async prepare(run: RoutineRun): Promise<void> {
    const abort = new AbortController();
    this.abort = abort;
    const { signal } = abort;
    try {
      await this.readOriginals(run, signal);
      const items = [...run.items];
      const total = items.reduce((sum, item) => sum + (renderRequest(item) ? item.seconds : 0), 0);
      let done = 0;
      // De a una: varias decodificadas a la vez cierran la app en iOS.
      for (const [index, item] of items.entries()) {
        const request = renderRequest(item);
        if (!request) {
          if (item.kind === 'song') this.blobs.set(item, this.originals.get(item.song.trackId)!);
          continue;
        }
        const render = await this.deps.render(request, signal, (progress) => {
          if (!signal.aborted) this.store.setState({ progress: (done + progress.done * item.seconds) / total });
        });
        if (signal.aborted) {
          discardQuietly(render);
          return;
        }
        done += item.seconds;
        items[index] = this.keepRender(item, render);
      }
      this.begin({ ...run, items, blockSec: secondsPerBlock(run.blocks, items) });
    } catch (error) {
      if (signal.aborted) return;
      this.fail(error instanceof RenderError ? error.failure : { kind: 'unknown' });
    }
  }

  /** Anota de qué grabación sale el elemento, ya con su duración real. */
  private keepRender<T extends RunItem>(item: T, render: RenderedSimulation): T {
    const { timeline, channels, restSoundFailed, blob } = render;
    const seconds = timeline.totalFrames / timeline.sampleRate;
    const made: T = item.kind === 'final' ? { ...item, seconds, timeline } : { ...item, seconds };
    this.renders.set(made, render);
    this.blobs.set(made, blob);
    this.store.setState((state) => ({
      mono: state.mono || channels === 1,
      restSoundFailed: state.restSoundFailed || restSoundFailed,
    }));
    return made;
  }

  /**
   * Leídos todos al principio: si nada se altera, durante la reproducción no se
   * consulta la base. También el de cada ritmo que empieza con una canción
   * cortada: si recibe más tiempo, arranca en el acto con la canción entera.
   */
  private async readOriginals({ items }: RoutineRun, signal: AbortSignal): Promise<void> {
    for (const [index, item] of items.entries()) {
      const opensBlock = items[index - 1]?.block !== item.block;
      if (item.kind === 'final' || (item.cut && !opensBlock)) continue;
      const { trackId, title } = item.song;
      const blob = this.originals.get(trackId) ?? (await this.deps.getBlob(trackId));
      signal.throwIfAborted();
      if (!blob) throw new RenderError({ kind: 'missing', title });
      this.originals.set(trackId, blob);
    }
  }

  private begin(run: RoutineRun): void {
    this.deps.recorder.startRoutine(this.state.name);
    this.store.setState({ phase: 'running', run, progress: 1 });
    countUse('routine');
    this.enterBlock();
    this.playItem(0, true);
  }

  // --- Tiempo ---

  /** El reloj de la actividad vuelve a cero. */
  private enterBlock(): void {
    this.cancelAdjust();
    this.settledGap = 0;
    this.waiting = null;
    this.blockStart = this.deps.now();
    this.store.setState({ blockElapsedSec: 0 });
  }

  private get blockSec(): number {
    const { run, itemIndex } = this.state;
    return run.blockSec[run.items[itemIndex]?.block ?? -1] ?? 0;
  }

  /** Tiempo real que le queda a la actividad. */
  private blockLeft(): number {
    const item = this.currentItem();
    if (item?.kind === 'final') return Math.max(0, item.seconds - this.state.currentTime);
    return Math.max(0, this.blockSec - (this.deps.now() - this.blockStart) / 1000);
  }

  /** Entre una canción y otra no suena nada, pero no está en pausa. */
  private get wantsToPlay(): boolean {
    return this.waiting?.autoplay ?? this.state.playing;
  }

  /** Música que falta sonar de la canción actual. */
  private songLeft(): number {
    const item = this.currentItem();
    if (this.waiting || !item) return 0;
    // La duración anotada al importar puede quedarse corta. La de una grabación es exacta.
    const seconds = item.kind === 'song' && !item.cut ? Math.max(item.seconds, this.fileSec) : item.seconds;
    return Math.max(0, seconds - this.state.currentTime);
  }

  /** Cuánto le sobra (o le falta, si es negativo) a la música para llegar justo al final del tiempo. */
  private musicGap(): number {
    const { run, itemIndex, rate } = this.state;
    const block = this.currentItem()?.block;
    const later = run.items.slice(itemIndex + 1).filter((item) => item.block === block);
    return (this.songLeft() + later.reduce((sum, { seconds }) => sum + seconds, 0)) / rate - this.blockLeft();
  }

  /**
   * Compara el reloj con la música y corrige lo que haga falta. Una pausa, otra
   * velocidad, un salto o una canción rota se resuelven igual: cambió la
   * diferencia entre los dos.
   */
  private follow(): void {
    const { phase, playing } = this.state;
    if (phase !== 'running' || this.closing || this.currentItem()?.kind !== 'song') return;
    const left = this.blockLeft();
    this.store.setState({ blockElapsedSec: this.blockSec - left });
    if (left <= 0) {
      if (!playing || this.songLeft() / this.state.rate > GRACE_SEC) this.leaveBlock(0, true);
      return;
    }
    if (!playing || this.waiting || this.rateTimer !== null) return;
    if (this.ending?.from === this.currentItem() && left <= FADE_SEC / this.state.rate + SWAP_LEAD_SEC) this.swapEnding();
    else if (Math.abs(this.musicGap() - this.settledGap) > TOLERANCE_SEC) void this.adjust();
  }

  /** Pasa a la actividad siguiente. `leftSec`: lo que le quedaba a esta. */
  private leaveBlock(leftSec: number, autoplay: boolean): void {
    const { run, itemIndex } = this.state;
    const next = nextBlockItem(run, itemIndex);
    if (next === -1) {
      this.complete();
      return;
    }
    if (leftSec > TOLERANCE_SEC) this.giveTime(leftSec);
    this.enterBlock();
    this.playItem(next, autoplay);
  }

  /** El resto de las canciones se elige cuando empieza el ritmo que lo recibe. */
  private giveTime(leftSec: number): void {
    const { run: current, itemIndex } = this.state;
    const { run, to } = carryOver(current, current.items[itemIndex]!.block, leftSec);
    const first = run.items[firstItemOf(run, to)];
    const track = first?.kind === 'song' && first.cut ? this.tracks.find(({ id }) => id === first.song.trackId) : undefined;
    const blob = track && this.originals.get(track.id);
    if (first?.kind !== 'song' || !track || !blob) {
      this.store.setState({ run });
      return;
    }
    // Estaba cortada para un tiempo que ya no es el suyo.
    const whole = wholeSong(first, track);
    this.blobs.set(whole, blob);
    this.store.setState({ run: { ...run, items: run.items.map((item) => (item === first ? whole : item)) } });
    this.drop(first);
  }

  // --- Reajuste de canciones ---

  /** Hace que la música termine junto con el tiempo de la actividad. */
  private async adjust(): Promise<void> {
    this.cancelAdjust();
    const abort = new AbortController();
    this.adjusting = abort;
    const { signal } = abort;
    const { run, itemIndex, currentTime, rate } = this.state;
    const item = run.items[itemIndex] as SongItem;
    const left = this.blockLeft();
    const songLeft = this.songLeft();
    this.settledGap = this.musicGap();
    /** Música que entra en el tiempo que queda. */
    const room = left * rate;
    const upcoming =
      songLeft > room + TOLERANCE_SEC * rate
        ? await this.shorten(item, currentTime + room, signal)
        : await this.fill(itemIndex, room - songLeft, signal);
    if (signal.aborted) return;
    this.adjusting = null;
    if (this.currentItem() !== item) {
      // Mientras se preparaba empezó otra canción: se calcula de nuevo desde ahí.
      upcoming?.forEach((made) => this.dropUnused(made));
      this.settledGap = 0;
      this.follow();
      return;
    }
    if (upcoming) {
      const previous = this.state.run;
      const next = replaceUpcoming(previous, itemIndex, upcoming);
      this.store.setState({ run: next });
      previous.items.forEach((old) => this.dropUnused(old));
      this.settledGap = (songLeft + upcoming.reduce((sum, { seconds }) => sum + seconds, 0)) / rate - left;
      this.keepSources(itemIndex);
    }
    const { waiting } = this;
    if (!waiting) {
      this.follow();
      return;
    }
    this.waiting = null;
    if (upcoming?.length) this.playItem(itemIndex + 1, waiting.autoplay);
    else this.leaveBlock(this.blockLeft(), waiting.autoplay);
  }

  /** La canción actual no entra: prepara su final con fade. Nada la sigue. */
  private async shorten(item: SongItem, seconds: number, signal: AbortSignal): Promise<SongItem[]> {
    const made = await this.renderSong(cutSong(item, seconds), signal);
    // Sin la grabación, se corta al cumplirse el tiempo.
    if (made) this.ending = { from: item, to: made };
    return [];
  }

  /** `null`: no hay con qué completar, y queda como estaba. */
  private async fill(itemIndex: number, musicSec: number, signal: AbortSignal): Promise<SongItem[] | null> {
    const { run } = this.state;
    const planned = planUpcoming(run, itemIndex, musicSec, this.usableTracks(), this.deps.random);
    if (planned.length === 0 && musicSec >= MIN_FILL_SEC) return null;
    const ready: SongItem[] = [];
    const discard = () => ready.forEach((made) => this.dropUnused(made));
    for (const item of planned) {
      const made = this.blobs.has(item) ? item : await this.prepareSong(item, signal);
      if (signal.aborted) {
        discard();
        return null;
      }
      if (!made) {
        // Se borró de la biblioteca: se completa con las demás.
        this.unusable.add(item.song.trackId);
        discard();
        return this.fill(itemIndex, musicSec, signal);
      }
      ready.push(made);
    }
    return ready;
  }

  private async prepareSong(item: SongItem, signal: AbortSignal): Promise<SongItem | null> {
    const { trackId } = item.song;
    const track = this.tracks.find(({ id }) => id === trackId);
    const blob = this.originals.get(trackId) ?? (await this.deps.getBlob(trackId).catch(() => null));
    if (signal.aborted || !blob || !track) return null;
    this.originals.set(trackId, blob);
    const made = item.cut ? await this.renderSong(item, signal) : null;
    if (made || signal.aborted) return made;
    // Sin lugar para grabar el corte, suena entera hasta que se cumpla el tiempo.
    const whole = item.cut ? wholeSong(item, track) : item;
    this.blobs.set(whole, blob);
    return whole;
  }

  /** `null` si se canceló o no se pudo. */
  private async renderSong(item: SongItem, signal: AbortSignal): Promise<SongItem | null> {
    try {
      const render = await this.deps.render(renderRequest(item)!, signal, () => undefined);
      if (!signal.aborted) return this.keepRender(item, render);
      discardQuietly(render);
    } catch {
      // Quien llama decide cómo seguir sin la grabación.
    }
    return null;
  }

  /** Sigue en el mismo punto, desde el archivo que termina con fade. */
  private swapEnding(): void {
    const { from, to } = this.ending!;
    this.ending = null;
    const { run, itemIndex, currentTime } = this.state;
    this.settledGap = 0;
    this.fileSec = 0;
    this.store.setState({ run: { ...run, items: run.items.map((item) => (item === from ? to : item)) } });
    this.session?.load(this.sourceOf(to), { startAt: currentTime, autoplay: true });
    this.drop(from);
    this.keepSources(itemIndex);
  }

  private cancelAdjust(): void {
    this.adjusting?.abort();
    this.adjusting = null;
    const { ending } = this;
    this.ending = null;
    if (ending) this.drop(ending.to);
  }

  private usableTracks(): Track[] {
    return this.tracks.filter(({ id }) => !this.unusable.has(id));
  }

  private dropUnused(item: RunItem): void {
    if (!this.state.run.items.includes(item)) this.drop(item);
  }

  /** Suelta su archivo y, si se grabó para él, borra la grabación. */
  private drop(item: RunItem): void {
    this.sources.get(item)?.dispose();
    this.sources.delete(item);
    this.blobs.delete(item);
    const render = this.renders.get(item);
    this.renders.delete(item);
    if (render) discardQuietly(render);
  }

  private cancelRateTimer(): void {
    if (this.rateTimer !== null) clearTimeout(this.rateTimer);
    this.rateTimer = null;
  }

  // --- Reproducción ---

  private playItem(index: number, autoplay: boolean): void {
    const { run, itemIndex } = this.state;
    const item = run.items[index]!;
    const source = this.sourceOf(item);
    if (item.block === run.items[itemIndex]?.block) this.applyRate();
    else {
      // Cada actividad empieza a velocidad normal.
      this.cancelRateTimer();
      this.store.setState({ rate: 1 });
      this.session?.setRate(1);
    }
    if (item.kind === 'final') this.session?.prepareLive(false);
    this.fileSec = 0;
    this.store.setState({ itemIndex: index, currentTime: 0 });
    this.announce();
    this.session?.load(source, { autoplay });
    // Al cargarla pudo verse que el tiempo ya se había cumplido: empezó otra, o terminó todo.
    if (this.state.phase !== 'running' || this.state.itemIndex !== index) return;
    this.keepSources(index);
  }

  private sourceOf(item: RunItem): AudioSource {
    let source = this.sources.get(item);
    if (!source) {
      source = this.deps.engine.createSource(this.blobs.get(item)!, this.contentOf(item));
      this.sources.set(item, source);
    }
    return source;
  }

  /**
   * El calentamiento cuenta como práctica, pero no de un baile. Una playlist suma
   * a la carpeta que tenía al empezar, aunque después se mueva o se borre.
   */
  private contentOf(item: RunItem): SoundContent | null {
    if (item.kind === 'final') return item.timeline && finalContent(item.plan.songs, item.timeline);
    const block = this.state.run.blocks[item.block];
    if (block?.kind === 'warmup') return songContent({ ...item.song, danceId: null }, item.seconds);
    return songContent(block?.kind === 'playlist' ? { ...item.song, folder: block.origin } : item.song, item.seconds);
  }

  /** Deja listos el que sigue y el comienzo del próximo bloque; suelta los demás. */
  private keepSources(current: number): void {
    const { run } = this.state;
    const wanted = new Set([current, current + 1, nextBlockItem(run, current)].flatMap((index) => run.items[index] ?? []));
    for (const item of wanted) this.sourceOf(item);
    for (const [item, source] of this.sources) {
      if (wanted.has(item)) continue;
      source.dispose();
      this.sources.delete(item);
    }
  }

  private handleChange(snapshot: PlaybackSnapshot): void {
    const { phase } = this.state;
    if (phase !== 'running' && phase !== 'ready') return;
    const playing = snapshot.status === 'playing' || snapshot.status === 'loading';
    const begins = phase === 'ready' && snapshot.status === 'playing';
    // Esperando el toque inicial el tiempo no corre.
    if (begins) this.enterBlock();
    this.fileSec = snapshot.duration;
    this.store.setState({ currentTime: snapshot.currentTime, playing, phase: begins ? 'running' : phase });
    this.watchClock();
    this.announce();
    this.follow();
  }

  /** Sin música el tiempo sigue: hay que mirarlo, y la pantalla no se apaga para que lo próximo empiece solo. */
  private watchClock(): void {
    const { phase, playing } = this.state;
    const counting = phase === 'running' && this.currentItem()?.kind === 'song';
    this.setAwake(playing || counting);
    if (counting && !playing) this.ticker ??= setInterval(() => this.follow(), TICK_MS);
    else this.stopTicker();
  }

  private stopTicker(): void {
    if (this.ticker !== null) clearInterval(this.ticker);
    this.ticker = null;
  }

  private currentItem(): RunItem | undefined {
    return this.state.run.items[this.state.itemIndex];
  }

  /** Dentro del evento `ended`: nada de lo que sigue puede esperar. */
  private handleEnded(): void {
    const item = this.currentItem();
    if (item) this.failed.delete(item);
    // Una final terminada no deja nada, aunque el último aviso de posición haya quedado atrás.
    this.playNext(true, item?.kind === 'final' ? 0 : this.blockLeft());
  }

  /** Lo que sigue en la actividad; si no hay más, completa el tiempo o pasa a la próxima. */
  private playNext(autoplay: boolean, leftSec: number): void {
    const { run, itemIndex } = this.state;
    const item = run.items[itemIndex]!;
    if (run.items[itemIndex + 1]?.block === item.block) this.playItem(itemIndex + 1, autoplay);
    else if (this.canContinue(leftSec)) {
      this.waiting = { autoplay };
      void this.adjust();
    } else this.leaveBlock(leftSec, autoplay);
  }

  private canContinue(leftSec: number): boolean {
    const { run, rate } = this.state;
    const item = this.currentItem();
    return item?.kind === 'song' && canFill(run, item.block, leftSec * rate, this.usableTracks());
  }

  /** Con la app suspendida esto se atrasa; el audio no depende de que corra. */
  private announce(): void {
    const { run, itemIndex, currentTime, blockElapsedSec, name } = this.state;
    const position = routinePosition(run, itemIndex, currentTime, blockElapsedSec);
    const item = run.items[itemIndex];
    if (!position || !item) return;
    const key = `${itemIndex}:${position.segment?.startFrame ?? 0}`;
    if (key === this.announced) return;
    this.announced = key;
    this.session?.setNowPlaying(this.deps.describe(position, item, name));
  }

  private handleFailure(failure: PlaybackFailure): void {
    const { itemIndex, currentTime, playing } = this.state;
    if (failure === 'blocked') {
      // En medio de la rutina alcanza con el botón de reproducir.
      if (itemIndex === 0 && currentTime === 0 && this.deps.recorder.routineSec === 0) this.store.setState({ phase: 'ready', playing: false });
      return;
    }
    const item = this.currentItem();
    if (!item) return;
    this.failed.add(item);
    if (item.kind === 'song') this.unusable.add(item.song.trackId);
    this.store.setState({ skipped: item });
    const left = this.blockLeft();
    const last = itemIndex + 1 >= this.state.run.items.length && !this.canContinue(left);
    if (last && this.deps.recorder.routineSec === 0) this.fail({ kind: 'playback' });
    // Si estaba en pausa, sigue en pausa.
    else this.playNext(playing, left);
  }

  /** De punta a punta: una canción que no se abrió no cambia eso, una actividad entera sí. */
  private get playedAll(): boolean {
    const { blocks, items } = this.state.run;
    const played = new Set(items.flatMap((item) => (this.failed.has(item) ? [] : [item.block])));
    return !this.skippedBlocks && played.size === blocks.length;
  }

  private complete(): void {
    this.closing = true;
    // En pausa ya no se cuenta nada más: el resumen es el definitivo.
    this.session?.pause();
    const { playedAll } = this;
    if (playedAll) countUse('routineDone');
    const recording = this.deps.recorder.finishRoutine(playedAll);
    const { name, run } = this.state;
    const unplayed = run.items.filter((item) => this.failed.has(item));
    const workout = recording?.summary ?? null;
    this.close({ ...INITIAL, phase: 'finished', name, run, unplayed, workout });
    recording?.saved.catch(() => {
      if (this.state.workout === workout) this.store.setState({ saveFailed: true });
    });
  }

  private fail(failure: RoutineFailure): void {
    this.close({ ...INITIAL, phase: 'failed', name: this.state.name, failure });
  }

  /** Única salida: devuelve el elemento a la biblioteca y borra los temporales. */
  private close(next: RoutineState): void {
    this.abort?.abort();
    this.abort = null;
    this.closing = true;
    this.songRequest = null;
    this.cancelAdjust();
    this.cancelRateTimer();
    this.stopTicker();
    this.waiting = null;
    this.setAwake(false);
    this.store.setState(next, true);
    // La pantalla de la rutina se cierra después: ya no tendría a quién avisarle.
    if (this.speedVisible) this.session?.prepareLive(false);
    this.session?.release();
    this.session = null;
    for (const source of this.sources.values()) source.dispose();
    this.sources.clear();
    this.blobs.clear();
    this.originals.clear();
    for (const render of this.renders.values()) discardQuietly(render);
    this.renders.clear();
    // Solo queda abierto si falló a mitad de camino: lo que sonó se conserva.
    void this.deps.recorder.finishRoutine(false)?.saved.catch(() => undefined);
  }
}
