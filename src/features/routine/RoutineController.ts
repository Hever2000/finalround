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
import { awakeSwitch } from '@/core/wakeLock';
import { routineProblems, type RoutinePlan } from '@/domain/routine';
import {
  firstItemOf,
  nextBlockItem,
  planRun,
  routinePosition,
  type RoutinePosition,
  type RoutineRun,
  type RunItem,
} from '@/domain/routineRun';
import { FADE_SEC, type Random } from '@/domain/simulation';
import { SILENCE } from '@/domain/restSound';
import type { Track } from '@/domain/track';
import { MIN_WORKOUT_SEC, WorkoutMeter, type Workout } from '@/domain/workout';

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
  playing: boolean;
  /** Algo se preparó en mono por falta de espacio. */
  mono: boolean;
  /** No se pudo leer el sonido elegido para el descanso de una final. */
  restSoundFailed: boolean;
  /** Lo último que no se pudo reproducir y se salteó. */
  skipped: RunItem | null;
  /** Al terminar: todo lo que no se pudo reproducir. */
  unplayed: readonly RunItem[];
  /** El entrenamiento del historial que todavía se está escribiendo. */
  recordingId: string | null;
  /** Resumen al terminar. Con menos de `MIN_WORKOUT_SEC` no queda en el historial. */
  workout: Workout | null;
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
  saveWorkout(workout: Workout): Promise<void>;
  /** Textos de la pantalla bloqueada. */
  describe(position: RoutinePosition, item: RunItem, name: string | null): NowPlaying;
  keepScreenAwake(): () => void;
  createId(): string;
  now(): number;
  random: Random;
}

const INITIAL: RoutineState = {
  phase: 'idle',
  name: null,
  run: { blocks: [], items: [] },
  progress: 0,
  itemIndex: 0,
  currentTime: 0,
  playing: false,
  mono: false,
  restSoundFailed: false,
  skipped: null,
  unplayed: [],
  recordingId: null,
  workout: null,
  saveFailed: false,
  failure: null,
};

/** Cada cuánto se guarda lo entrenado mientras suena. */
const SAVE_EVERY_SEC = 15;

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
  private renders: RenderedSimulation[] = [];
  private blobs: Blob[] = [];
  private readonly sources = new Map<number, AudioSource>();
  private meter: WorkoutMeter | null = null;
  private workout: Pick<Workout, 'id' | 'startedAt'> | null = null;
  private savedSec = 0;
  private skippedBlocks = false;
  /** Elementos que no se pudieron abrir. */
  private readonly failed = new Set<number>();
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
    this.skippedBlocks = false;
    this.failed.clear();
    this.savedSec = 0;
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

  toggle(): void {
    if (this.state.playing) this.session?.pause();
    else this.session?.play();
  }

  /** En pausa sigue en pausa. En el último bloque, termina. */
  skipBlock(): void {
    const { phase, run, itemIndex, playing } = this.state;
    if (phase !== 'running') return;
    this.skippedBlocks = true;
    const next = nextBlockItem(run, itemIndex);
    if (next === -1) this.complete();
    else this.playItem(next, playing);
  }

  restartBlock(): void {
    const { phase, run, itemIndex, playing } = this.state;
    const item = run.items[itemIndex];
    if (phase !== 'running' || !item) return;
    const first = firstItemOf(run, item.block);
    if (first === itemIndex) this.session?.seek(0);
    else this.playItem(first, playing);
  }

  dismissSkipped(): void {
    this.store.setState({ skipped: null });
  }

  /** Deja en el historial lo entrenado hasta ahora. */
  save(): void {
    const workout = this.summary(false);
    if (!workout || !isRoutineActive(this.state) || workout.totalSec < MIN_WORKOUT_SEC) return;
    this.savedSec = workout.totalSec;
    // Si falla, se reintenta con el próximo guardado; al terminar, se avisa.
    void this.deps.saveWorkout(workout).catch(() => undefined);
  }

  private async prepare(run: RoutineRun): Promise<void> {
    const abort = new AbortController();
    this.abort = abort;
    const { signal } = abort;
    try {
      const originals = await this.readOriginals(run, signal);
      const items = [...run.items];
      const blobs: Blob[] = [];
      const total = items.reduce((sum, item) => sum + (renderRequest(item) ? item.seconds : 0), 0);
      let done = 0;
      // De a una: varias decodificadas a la vez cierran la app en iOS.
      for (const [index, item] of items.entries()) {
        const request = renderRequest(item);
        if (!request) {
          blobs.push(originals.get(index)!);
          continue;
        }
        const render = await this.deps.render(request, signal, (progress) => {
          if (!signal.aborted) this.store.setState({ progress: (done + progress.done * item.seconds) / total });
        });
        if (signal.aborted) {
          discardQuietly(render);
          return;
        }
        this.renders.push(render);
        blobs.push(render.blob);
        done += item.seconds;
        const { timeline, channels, restSoundFailed } = render;
        const seconds = timeline.totalFrames / timeline.sampleRate;
        items[index] = item.kind === 'final' ? { ...item, seconds, timeline } : { ...item, seconds };
        this.store.setState((state) => ({
          mono: state.mono || channels === 1,
          restSoundFailed: state.restSoundFailed || restSoundFailed,
        }));
      }
      this.blobs = blobs;
      this.begin({ ...run, items });
    } catch (error) {
      if (signal.aborted) return;
      this.fail(error instanceof RenderError ? error.failure : { kind: 'unknown' });
    }
  }

  /** Leídos todos al principio: durante la reproducción no se consulta la base. */
  private async readOriginals({ items }: RoutineRun, signal: AbortSignal): Promise<Map<number, Blob>> {
    const byTrack = new Map<string, Blob>();
    const originals = new Map<number, Blob>();
    for (const [index, item] of items.entries()) {
      if (item.kind === 'final' || item.cut) continue;
      const { trackId, title } = item.song;
      const blob = byTrack.get(trackId) ?? (await this.deps.getBlob(trackId));
      signal.throwIfAborted();
      if (!blob) throw new RenderError({ kind: 'missing', title });
      byTrack.set(trackId, blob);
      originals.set(index, blob);
    }
    return originals;
  }

  private begin(run: RoutineRun): void {
    this.meter = new WorkoutMeter(this.deps.now);
    this.workout = { id: this.deps.createId(), startedAt: this.deps.now() };
    this.store.setState({ phase: 'running', run, progress: 1, recordingId: this.workout.id });
    this.playItem(0, true);
  }

  private playItem(index: number, autoplay: boolean): void {
    const source = this.sourceOf(index);
    this.meter?.restart();
    this.store.setState({ itemIndex: index, currentTime: 0 });
    this.announce();
    this.session?.load(source, { autoplay });
    this.keepSources(index);
    this.save();
  }

  private sourceOf(index: number): AudioSource {
    let source = this.sources.get(index);
    if (!source) {
      source = this.deps.engine.createSource(this.blobs[index]!);
      this.sources.set(index, source);
    }
    return source;
  }

  /** Deja listos el que sigue y el comienzo del próximo bloque; suelta los demás. */
  private keepSources(current: number): void {
    const { run } = this.state;
    const wanted = new Set([current, current + 1, nextBlockItem(run, current)]);
    for (const index of wanted) if (run.items[index]) this.sourceOf(index);
    for (const [index, source] of this.sources) {
      if (wanted.has(index)) continue;
      source.dispose();
      this.sources.delete(index);
    }
  }

  private handleChange(snapshot: PlaybackSnapshot): void {
    const { phase, playing: wasPlaying } = this.state;
    if (phase !== 'running' && phase !== 'ready') return;
    const playing = snapshot.status === 'playing' || snapshot.status === 'loading';
    // Sin duración, el archivo recién se está abriendo: la posición todavía no vale.
    if (snapshot.duration > 0) this.measure(snapshot.currentTime, wasPlaying);
    this.store.setState({
      currentTime: snapshot.currentTime,
      playing,
      phase: phase === 'ready' && snapshot.status === 'playing' ? 'running' : phase,
    });
    this.setAwake(playing);
    this.announce();
    const pausedNow = wasPlaying && !playing;
    if (pausedNow || (this.meter?.totalSec ?? 0) - this.savedSec >= SAVE_EVERY_SEC) this.save();
  }

  private measure(position: number, sounding: boolean): void {
    const item = this.currentItem();
    if (item) this.meter?.advance(item, this.inWarmup(item), position, sounding);
  }

  private currentItem(): RunItem | undefined {
    return this.state.run.items[this.state.itemIndex];
  }

  private inWarmup(item: RunItem): boolean {
    return this.state.run.blocks[item.block]?.kind === 'warmup';
  }

  /** Dentro del evento `ended`: nada de lo que sigue puede esperar. */
  private handleEnded(): void {
    const item = this.currentItem();
    if (item) this.meter?.end(item, this.inWarmup(item));
    this.failed.delete(this.state.itemIndex);
    this.playNext(true);
  }

  private playNext(autoplay: boolean): void {
    const next = this.state.itemIndex + 1;
    if (next < this.state.run.items.length) this.playItem(next, autoplay);
    else this.complete();
  }

  /** Con la app suspendida esto se atrasa; el audio no depende de que corra. */
  private announce(): void {
    const { run, itemIndex, currentTime, name } = this.state;
    const position = routinePosition(run, itemIndex, currentTime);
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
      if (itemIndex === 0 && currentTime === 0 && this.meter?.totalSec === 0) this.store.setState({ phase: 'ready', playing: false });
      return;
    }
    this.failed.add(itemIndex);
    this.store.setState({ skipped: this.currentItem() ?? null });
    const last = itemIndex + 1 >= this.state.run.items.length;
    if (last && this.meter?.totalSec === 0) this.fail({ kind: 'playback' });
    // Si estaba en pausa, sigue en pausa.
    else this.playNext(playing);
  }

  /** De punta a punta: una canción que no se abrió no cambia eso, una actividad entera sí. */
  private get playedAll(): boolean {
    const { blocks, items } = this.state.run;
    const played = new Set(items.flatMap(({ block }, index) => (this.failed.has(index) ? [] : [block])));
    return !this.skippedBlocks && played.size === blocks.length;
  }

  private summary(completed: boolean): Workout | null {
    if (!this.meter || !this.workout) return null;
    return { ...this.workout, ...this.meter.summary(), routineName: this.state.name, completed };
  }

  private complete(): void {
    const workout = this.summary(this.playedAll);
    const { name, run } = this.state;
    const unplayed = run.items.filter((_, index) => this.failed.has(index));
    this.close({ ...INITIAL, phase: 'finished', name, run, unplayed, workout });
    if (!workout || workout.totalSec < MIN_WORKOUT_SEC) return;
    void this.deps.saveWorkout(workout).catch(() => {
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
    this.setAwake(false);
    this.store.setState(next, true);
    this.session?.release();
    this.session = null;
    for (const source of this.sources.values()) source.dispose();
    this.sources.clear();
    this.blobs = [];
    this.renders.forEach(discardQuietly);
    this.renders = [];
    this.meter = null;
    this.workout = null;
  }
}
