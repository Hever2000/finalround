import { createStore, type StoreApi } from 'zustand/vanilla';
import type { AudioEngine, AudioSession, AudioSource, NowPlaying, PlaybackFailure, PlaybackSnapshot } from '@/core/audio';
import { RenderError, type RenderFailure, type RenderProgress, type RenderRequest, type RenderedSimulation } from '@/core/render';
import type { DanceId } from '@/domain/dances';
import type { RestSound } from '@/domain/simulation';
import { positionAt, previousTarget, skipTarget, type Timeline } from '@/domain/timeline';

export interface SimulationSong {
  trackId: string;
  danceId: DanceId;
  title: string;
  artist: string;
  durationSec: number;
  playsSec: number;
}

export interface SimulationPlan {
  songs: readonly SimulationSong[];
  fadeSec: number;
  restSec: number;
  restSound: RestSound;
}

export type SimulationFailure = RenderFailure | { kind: 'playback' };

export interface SimulationState {
  /** `ready`: el audio está listo, pero el navegador exige un toque para empezar. */
  phase: 'idle' | 'preparing' | 'ready' | 'running' | 'finished' | 'failed';
  songs: readonly SimulationSong[];
  progress: RenderProgress;
  timeline: Timeline | null;
  currentTime: number;
  playing: boolean;
  /** Se preparó en mono por falta de espacio. */
  mono: boolean;
  /** No se pudo leer el sonido elegido para el descanso. */
  restSoundFailed: boolean;
  failure: SimulationFailure | null;
}

export interface SimulationDeps {
  engine: AudioEngine;
  render(
    request: RenderRequest,
    signal: AbortSignal,
    onProgress: (progress: RenderProgress) => void,
  ): Promise<RenderedSimulation>;
  /** Textos de la pantalla bloqueada para un tramo. */
  describe(songs: readonly SimulationSong[], kind: 'dance' | 'rest', dance: number): NowPlaying;
  keepScreenAwake(): () => void;
}

const INITIAL: SimulationState = {
  phase: 'idle',
  songs: [],
  progress: { song: 0, done: 0 },
  timeline: null,
  currentTime: 0,
  playing: false,
  mono: false,
  restSoundFailed: false,
  failure: null,
};

export const isSimulationActive = ({ phase }: SimulationState): boolean =>
  phase === 'preparing' || phase === 'ready' || phase === 'running';

/**
 * Prepara la simulación en un único audio y lo reproduce. El baile y el tiempo
 * restante salen siempre de `currentTime`: no hay temporizadores.
 */
export class SimulationController {
  readonly store: StoreApi<SimulationState> = createStore<SimulationState>(() => INITIAL);
  private session: AudioSession | null = null;
  private source: AudioSource | null = null;
  private render: RenderedSimulation | null = null;
  private abort: AbortController | null = null;
  private plan: SimulationPlan | null = null;
  private announcedSegment = -1;
  private allowSleep: (() => void) | null = null;

  constructor(private readonly deps: SimulationDeps) {}

  private get state(): SimulationState {
    return this.store.getState();
  }

  /** Debe llamarse dentro del toque: iOS habilita el audio en ese momento. */
  start(plan: SimulationPlan): void {
    if (isSimulationActive(this.state) || plan.songs.length === 0) return;
    this.plan = plan;
    this.session = this.deps.engine.acquire('simulation', {
      onChange: (snapshot) => this.handleChange(snapshot),
      onEnded: () => this.close({ ...INITIAL, phase: 'finished', songs: plan.songs }),
      onError: (failure) => this.handleFailure(failure),
      onPrevious: () => this.previous(),
      onNext: () => this.skip(),
    });
    this.session.prime();
    this.session.setRate(1);
    this.store.setState({ ...INITIAL, phase: 'preparing', songs: plan.songs });
    this.setAwake(true);
    void this.prepare(plan);
  }

  repeat(): void {
    if (this.plan) this.start(this.plan);
  }

  /** Vuelve a la configuración después de terminar o fallar. */
  dismiss(): void {
    if (!isSimulationActive(this.state)) this.store.setState(INITIAL);
  }

  cancel(): void {
    if (isSimulationActive(this.state)) this.close(INITIAL);
  }

  toggle(): void {
    if (this.state.playing) this.session?.pause();
    else this.session?.play();
  }

  skip(): void {
    const { timeline, currentTime } = this.state;
    const target = timeline && skipTarget(timeline, currentTime);
    if (target !== null) this.session?.seek(target);
  }

  previous(): void {
    const { timeline, currentTime } = this.state;
    if (timeline) this.session?.seek(previousTarget(timeline, currentTime));
  }

  private async prepare(plan: SimulationPlan): Promise<void> {
    const abort = new AbortController();
    this.abort = abort;
    try {
      const render = await this.deps.render(plan, abort.signal, (progress) => {
        if (!abort.signal.aborted) this.store.setState({ progress });
      });
      if (abort.signal.aborted) {
        discardQuietly(render);
        return;
      }
      this.begin(render);
    } catch (error) {
      if (abort.signal.aborted) return;
      this.fail(error instanceof RenderError ? error.failure : { kind: 'unknown' });
    }
  }

  private begin(render: RenderedSimulation): void {
    this.render = render;
    this.source = this.deps.engine.createSource(render.blob);
    this.announcedSegment = -1;
    const { timeline, channels, restSoundFailed } = render;
    this.store.setState({ phase: 'running', timeline, mono: channels === 1, restSoundFailed });
    this.session?.load(this.source, { autoplay: true });
  }

  private handleChange(snapshot: PlaybackSnapshot): void {
    const { timeline, phase } = this.state;
    if (!timeline) return;
    const playing = snapshot.status === 'playing' || snapshot.status === 'loading';
    this.store.setState({
      currentTime: snapshot.currentTime,
      playing,
      phase: phase === 'ready' && snapshot.status === 'playing' ? 'running' : phase,
    });
    this.setAwake(playing);
    this.announce(timeline, snapshot.currentTime);
  }

  /** Con la app suspendida esto se atrasa; el audio no depende de que corra. */
  private announce(timeline: Timeline, currentTime: number): void {
    const { index, segment } = positionAt(timeline, currentTime);
    if (index === this.announcedSegment) return;
    this.announcedSegment = index;
    this.session?.setNowPlaying(this.deps.describe(this.state.songs, segment.kind, segment.dance));
  }

  private handleFailure(failure: PlaybackFailure): void {
    if (failure === 'unplayable') this.fail({ kind: 'playback' });
    // En medio de la simulación alcanza con el botón de reproducir.
    else if (this.state.currentTime === 0) this.store.setState({ phase: 'ready', playing: false });
  }

  private fail(failure: SimulationFailure): void {
    this.close({ ...INITIAL, phase: 'failed', failure });
  }

  /** Única salida: devuelve el elemento a la biblioteca y borra los temporales. */
  private close(next: SimulationState): void {
    this.abort?.abort();
    this.abort = null;
    this.setAwake(false);
    this.store.setState(next, true);
    this.session?.release();
    this.session = null;
    this.source?.dispose();
    this.source = null;
    if (this.render) discardQuietly(this.render);
    this.render = null;
  }

  private setAwake(awake: boolean): void {
    if (awake) {
      this.allowSleep ??= this.deps.keepScreenAwake();
    } else {
      this.allowSleep?.();
      this.allowSleep = null;
    }
  }
}

/** Si el borrado falla, los restos se limpian al abrir la app. */
function discardQuietly(render: RenderedSimulation): void {
  void render.discard().catch(() => undefined);
}
