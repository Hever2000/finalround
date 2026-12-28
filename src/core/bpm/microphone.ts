import type { TempoRange } from '@/domain/tempo';
import type { LiveTempo } from '@/domain/tempoEstimate';
import { setAudioSessionType, type AudioEngine } from '../audio';
import type { CaptureLevel } from './capture.worklet';
// `?worker&url`: Vite compila el worklet a un archivo propio y devuelve su dirección.
// oxlint-disable-next-line import/default
import captureUrl from './capture.worklet.ts?worker&url';
import { createTempoWorker, type TempoWorker } from './tempoWorker';

export type MicrophoneFailure = 'insecure' | 'unsupported' | 'denied' | 'noDevice' | 'busy' | 'unknown';

/** Por qué dejó de escuchar sin que la persona lo pidiera. */
export type MicrophoneInterruption = 'hidden' | 'ended' | 'playback';

export interface MicrophoneCallbacks {
  onListening(): void;
  onLevel(level: CaptureLevel): void;
  onTempo(tempo: LiveTempo): void;
  onFailure(failure: MicrophoneFailure): void;
  onInterrupted(reason: MicrophoneInterruption): void;
}

export interface MicrophoneSession {
  /** Suelta el micrófono. Se puede llamar en cualquier momento, y más de una vez. */
  stop(): void;
}

/** Alcanza para el pulso y reduce a la mitad el trabajo del analizador. */
const TARGET_RATE = 22_050;

/** Sin los filtros de llamada: están hechos para la voz y borran la música. */
export const MICROPHONE_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
};

export function failureOf(error: unknown): MicrophoneFailure {
  const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'noDevice';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  return 'unknown';
}

function unavailable(): MicrophoneFailure | null {
  if (!globalThis.isSecureContext) return 'insecure';
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined') {
    return 'unsupported';
  }
  return null;
}

/** Debe llamarse dentro del toque: abre el permiso y habilita el contexto de audio. */
export function listenToMicrophone(engine: AudioEngine, range: TempoRange, callbacks: MicrophoneCallbacks): MicrophoneSession {
  const problem = unavailable();
  if (problem) {
    callbacks.onFailure(problem);
    return { stop: () => undefined };
  }

  const cleanups: (() => void)[] = [];
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    // En orden inverso; la categoría de audio se repone recién al soltar el micrófono.
    for (const cleanup of cleanups.toReversed()) cleanup();
  };
  const fail = (failure: MicrophoneFailure) => {
    if (stopped) return;
    stop();
    callbacks.onFailure(failure);
  };
  const interrupt = (reason: MicrophoneInterruption) => {
    if (stopped) return;
    stop();
    callbacks.onInterrupted(reason);
  };

  engine.pauseActive();
  cleanups.push(setAudioSessionType('play-and-record'));
  cleanups.push(engine.onPlayingChange((playing) => playing && interrupt('playback')));
  const onVisibility = () => document.visibilityState === 'hidden' && interrupt('hidden');
  document.addEventListener('visibilitychange', onVisibility);
  cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));

  const open = async () => {
    const context = new AudioContext();
    cleanups.push(() => void context.close().catch(() => undefined));
    // Sin esperar: iOS solo lo permite dentro del toque.
    void context.resume().catch(() => undefined);

    const stream = await navigator.mediaDevices.getUserMedia(MICROPHONE_CONSTRAINTS);
    const release = () => {
      for (const track of stream.getTracks()) track.stop();
    };
    // Se pudo cancelar mientras el navegador preguntaba.
    if (stopped) return release();
    cleanups.push(release);
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => interrupt('ended'));

    await context.audioWorklet.addModule(captureUrl);
    if (stopped) return;
    const decimation = Math.max(1, Math.round(context.sampleRate / TARGET_RATE));
    const capture = new AudioWorkletNode(context, 'finalround-capture', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
      processorOptions: { decimation },
    });
    capture.addEventListener('processorerror', () => fail('unknown'));
    capture.port.onmessage = ({ data }: MessageEvent<CaptureLevel>) => {
      if (!stopped) callbacks.onLevel(data);
    };

    const worker: TempoWorker = createTempoWorker(
      (response) => {
        if (!stopped && response.type === 'live') callbacks.onTempo(response.tempo);
      },
      () => fail('unknown'),
    );
    cleanups.push(() => worker.close());
    const { port1, port2 } = new MessageChannel();
    worker.post({ type: 'live', port: port1, sampleRate: context.sampleRate / decimation, range }, [port1]);
    capture.port.postMessage(port2, [port2]);

    const source = context.createMediaStreamSource(stream);
    source.connect(capture);
    // La salida del nodo es silencio: conectarla solo hace que el navegador lo ejecute.
    capture.connect(context.destination);
    cleanups.push(() => {
      source.disconnect();
      capture.disconnect();
    });
    // Una llamada entrante suspende el contexto en iOS.
    context.addEventListener('statechange', () => {
      if (context.state !== 'running') interrupt('ended');
    });
    // El permiso pudo dejarlo suspendido: con el micrófono abierto, iOS ya permite reanudarlo.
    void context.resume().catch(() => undefined);
    callbacks.onListening();
  };

  open().catch((error: unknown) => fail(failureOf(error)));
  return { stop };
}
