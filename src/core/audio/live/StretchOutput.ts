import type { StretchNode } from 'signalsmith-stretch';
// `?worker&url`: el worklet sale como archivo propio y entra en el precaché.
// oxlint-disable-next-line import/default
import workletUrl from './stretch.worklet.ts?worker&url';
import { decodePcm } from './decodePcm';
import { RateClock } from './RateClock';
import type { LiveOutput } from './types';

/**
 * Bloques de la configuración de fábrica. `splitComputation` reparte cada cálculo
 * entre varios ciclos de audio: suma 30 ms de demora y evita picos de CPU.
 */
const STRETCH = { blockMs: 120, intervalMs: 30, splitComputation: true };
/** Lo que tarda en oírse un cambio dentro del algoritmo: medio bloque más un intervalo. */
const STRETCH_LATENCY = 0.09;
const FADE_IN = 0.03;
const FADE_OUT = 0.03;
/** Aire para que el pedido llegue al hilo de audio antes de que haga falta. */
const LEAD = 0.02;
const START_TIMEOUT_MS = 1000;
const POLL_MS = 10;
/** Si el worklet no responde, no hay modo en vivo, pero el contexto no queda andando. */
const OPEN_TIMEOUT_MS = 10_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Estira el tiempo dentro de un AudioWorklet: cambiar la velocidad es mover un parámetro. */
export class StretchOutput implements LiveOutput {
  onStopped: (() => void) | null = null;
  unlocked = false;
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private stretch: Promise<StretchNode> | null = null;
  private node: StretchNode | null = null;
  private readonly clock = new RateClock();
  private decoding: Promise<unknown> = Promise.resolve();
  private loadToken = 0;
  private volume = 1;
  /** Alguien quiere el contexto en marcha. */
  private running = false;
  /** Además, ya se le pidió sonar. */
  private sounding = false;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;

  /** Un solo contexto mientras la app está a la vista: iOS habilita cada uno por separado. */
  unlock(onUnlocked: () => void): void {
    if (this.unlocked || typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined') return;
    const context = (this.context ??= this.createContext());
    context
      .resume()
      .then(() => {
        if (this.unlocked || context !== this.context) return;
        this.unlocked = true;
        if (!this.running) void context.suspend().catch(() => undefined);
        onUnlocked();
      })
      .catch(() => undefined);
  }

  async load(blob: Blob): Promise<boolean> {
    this.unload();
    const token = this.loadToken;
    const cancelled = () => token !== this.loadToken;
    const { context } = this;
    if (!context) return false;
    // Una decodificación no se puede interrumpir: la siguiente espera, para no sumar dos en memoria.
    const run = this.decoding.then(() => (cancelled() ? null : decodePcm(blob, context.sampleRate, cancelled)));
    this.decoding = run.catch(() => undefined);
    try {
      const [pcm, node] = await Promise.all([run, this.openStretch(context)]);
      if (!pcm || cancelled()) return false;
      void node.addBuffers(pcm, pcm.map((channel) => channel.buffer));
      return true;
    } catch {
      return false;
    }
  }

  unload(): void {
    this.loadToken += 1;
    void this.node?.dropBuffers();
  }

  async start(): Promise<boolean> {
    const { context } = this;
    if (!context || !this.node) return false;
    this.cancelSuspend();
    this.running = true;
    // iOS puede dejar la promesa pendiente o decir que corre sin correr: manda el reloj.
    void context.resume().catch(() => undefined);
    const deadline = performance.now() + START_TIMEOUT_MS;
    let from: number | null = null;
    // Mientras espera, la app puede ocultarse y tirar este contexto.
    const current = () => this.running && context === this.context;
    while (current() && performance.now() < deadline) {
      if (context.state === 'running') {
        from ??= context.currentTime;
        if (context.currentTime > from) return true;
      }
      await wait(POLL_MS);
    }
    // El próximo toque vuelve a habilitarlo.
    if (current()) this.unlocked = false;
    return false;
  }

  play(position: number, rate: number): number {
    this.sounding = true;
    const context = this.context!;
    const at = context.currentTime + STRETCH_LATENCY + LEAD;
    const heardIn = at - context.currentTime + this.outputLatency;
    this.send(this.clock.start(at, position + heardIn * rate, rate));
    const gain = this.gain!.gain;
    gain.cancelScheduledValues(0);
    gain.setValueAtTime(0, at);
    gain.linearRampToValueAtTime(this.volume, at + FADE_IN);
    return (heardIn + FADE_IN) * 1000;
  }

  setRate(rate: number): void {
    this.send(this.clock.change(this.context!.currentTime + STRETCH_LATENCY, rate));
  }

  seek(position: number): void {
    const at = this.context!.currentTime + STRETCH_LATENCY;
    this.send(this.clock.start(at, position, this.clock.rate));
  }

  position(): number {
    return this.context ? this.clock.positionAt(this.context.currentTime - this.outputLatency) : 0;
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.running) this.gain?.gain.setTargetAtTime(volume, this.context!.currentTime, 0.01);
  }

  silence(now: boolean): void {
    this.running = false;
    this.sounding = false;
    this.cancelSuspend();
    const { context, gain } = this;
    if (!context || !gain) return;
    const time = context.currentTime;
    gain.gain.cancelScheduledValues(0);
    gain.gain.setValueAtTime(gain.gain.value, time);
    gain.gain.linearRampToValueAtTime(0, time + FADE_OUT);
    const suspend = () => void context.suspend().catch(() => undefined);
    if (now) suspend();
    else this.suspendTimer = setTimeout(suspend, FADE_OUT * 1000 + 50);
  }

  discard(): void {
    this.unload();
    this.silence(true);
    void this.context?.close().catch(() => undefined);
    this.context = null;
    this.gain = null;
    this.node = null;
    this.stretch = null;
    this.unlocked = false;
  }

  /** Bluetooth suma aquí cientos de ms. No todos los navegadores lo informan. */
  private get outputLatency(): number {
    return this.context?.outputLatency || this.context?.baseLatency || 0;
  }

  private createContext(): AudioContext {
    const context = new AudioContext({ latencyHint: 'balanced' });
    this.gain = new GainNode(context, { gain: 0 });
    this.gain.connect(context.destination);
    context.addEventListener('statechange', () => {
      if (this.sounding && context.state !== 'running') this.onStopped?.();
    });
    return context;
  }

  private openStretch(context: AudioContext): Promise<StretchNode> {
    if (this.stretch) return this.stretch;
    const opening = import('signalsmith-stretch').then(async ({ default: create }) => {
      create.moduleUrl = workletUrl;
      // El procesador puede no crearse mientras el contexto está suspendido.
      void context.resume().catch(() => undefined);
      // La entrada no se usa, pero sin ella el procesador falla.
      const node = await Promise.race([
        create(context, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }),
        wait(OPEN_TIMEOUT_MS).then(() => null),
      ]);
      if (context !== this.context) throw new Error('discarded');
      if (!this.running) void context.suspend().catch(() => undefined);
      if (!node) throw new Error('worklet');
      // Después de un error, el nodo queda mudo para siempre.
      node.addEventListener('processorerror', () => {
        node.disconnect();
        if (node !== this.node) return;
        this.node = null;
        this.stretch = null;
        this.onStopped?.();
      });
      void node.configure(STRETCH);
      node.connect(this.gain!);
      this.node = node;
      return node;
    });
    // Si falló la descarga, el próximo tema lo intenta de nuevo.
    opening.catch(() => {
      if (this.stretch === opening) this.stretch = null;
    });
    this.stretch = opening;
    return opening;
  }

  private send({ at, input, rate }: { at: number; input: number; rate: number }): void {
    void this.node?.schedule({ outputTime: at, output: at, input, rate, active: true });
  }

  private cancelSuspend(): void {
    if (this.suspendTimer !== null) clearTimeout(this.suspendTimer);
    this.suspendTimer = null;
  }
}
