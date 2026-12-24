import { buildTimeline, type Timeline } from '@/domain/timeline';
import { totalSeconds } from '@/domain/simulation';
import { WAV_HEADER_BYTES, wavHeader } from '../audio/wav';
import { addRenderPart, deleteRenderParts, getAudioBlob, listRenderParts } from '../db';
import { createId } from '../id';
import { availableBytes, isQuotaError } from '../storage/storage';
import { decodeStart } from './decode';
import type { ChannelCount } from './pcm';
import { createPcmConverter, type PcmConverter } from './pcmConverter';
import { holdRenderLock } from './renderLock';

export const RENDER_SAMPLE_RATE = 44_100;
const BYTES_PER_SAMPLE = 2;
/** Lugar que se deja libre además del render. */
const SPACE_MARGIN_BYTES = 10_000_000;

export interface RenderSong {
  trackId: string;
  title: string;
  /** Lo que se pidió para el baile. */
  durationSec: number;
  /** Lo que se espera que suene: menos, si la canción es corta. */
  playsSec: number;
}

export interface RenderRequest {
  songs: readonly RenderSong[];
  fadeSec: number;
  restSec: number;
}

export type RenderFailure =
  | { kind: 'missing' | 'undecodable'; title: string }
  /** No entra ni siquiera en mono. */
  | { kind: 'space' | 'unknown' };

export class RenderError extends Error {
  constructor(readonly failure: RenderFailure) {
    super(failure.kind);
    this.name = 'RenderError';
  }
}

export interface RenderProgress {
  /** Canción en curso, desde 0. */
  song: number;
  /** Fracción del total ya terminada. */
  done: number;
}

export interface RenderedSimulation {
  blob: Blob;
  timeline: Timeline;
  channels: ChannelCount;
  /** Borra los temporales. El blob los usa: llamar solo al terminar de reproducir. */
  discard(): Promise<void>;
}

export interface RenderDeps {
  getBlob(trackId: string): Promise<Blob | null>;
  decode(blob: Blob, maxFrames: number, sampleRate: number): Promise<Float32Array<ArrayBuffer>[]>;
  createConverter(): PcmConverter;
  availableBytes(): Promise<number | null>;
}

const browserDeps: RenderDeps = {
  getBlob: getAudioBlob,
  decode: decodeStart,
  createConverter: createPcmConverter,
  availableBytes,
};

const toFrames = (seconds: number) => Math.round(seconds * RENDER_SAMPLE_RATE);

export function estimateBytes({ songs, restSec }: RenderRequest, channels: ChannelCount): number {
  const seconds = totalSeconds(songs.map((song) => song.playsSec), restSec);
  return WAV_HEADER_BYTES + toFrames(seconds) * channels * BYTES_PER_SAMPLE;
}

/**
 * Arma la simulación completa en un solo WAV, con fades y silencios grabados.
 * Un tema por vez: cinco decodificados juntos cierran la app en iOS.
 */
export async function renderSimulation(
  request: RenderRequest,
  signal: AbortSignal,
  onProgress: (progress: RenderProgress) => void = () => undefined,
  deps: RenderDeps = browserDeps,
): Promise<RenderedSimulation> {
  const available = await deps.availableBytes();
  const fits = (channels: ChannelCount) =>
    available === null || available >= estimateBytes(request, channels) + SPACE_MARGIN_BYTES;
  const options = ([2, 1] as const).filter(fits);

  for (const channels of options) {
    try {
      return await renderWith(channels, request, signal, onProgress, deps);
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof RenderError) throw error;
      if (!isQuotaError(error)) throw new RenderError({ kind: 'unknown' });
      // La cuota informada es aproximada: si se llenó igual, se prueba en mono.
    }
  }
  throw new RenderError({ kind: 'space' });
}

async function renderWith(
  channels: ChannelCount,
  request: RenderRequest,
  signal: AbortSignal,
  onProgress: (progress: RenderProgress) => void,
  deps: RenderDeps,
): Promise<RenderedSimulation> {
  const renderId = createId();
  const unlock = await holdRenderLock();
  const discard = async () => {
    try {
      await deleteRenderParts(renderId);
    } finally {
      unlock();
    }
  };
  let converter: PcmConverter | null = null;
  try {
    converter = deps.createConverter();
    const danceFrames: number[] = [];
    for (const [song, { trackId, title, durationSec }] of request.songs.entries()) {
      const report = (fraction: number) => onProgress({ song, done: (song + fraction) / request.songs.length });
      report(0);
      const decoded = await abortable(signal, decodeSong(trackId, title, toFrames(durationSec), deps));
      danceFrames.push(decoded[0]!.length);
      report(0.6);
      const pcm = await abortable(
        signal,
        converter.convert({ channels: decoded, outputChannels: channels, fadeFrames: toFrames(request.fadeSec) }),
      );
      report(0.8);
      await abortable(signal, addRenderPart({ renderId, index: song, blob: new Blob([pcm]) }));
      report(1);
    }
    const restFrames = toFrames(request.restSec);
    // Releídos de la base: el navegador puede servirlos desde el disco.
    const parts = await abortable(signal, listRenderParts(renderId));
    const timeline = buildTimeline(danceFrames, restFrames, RENDER_SAMPLE_RATE);
    return { blob: assemble(timeline, parts, channels), timeline, channels, discard };
  } catch (error) {
    await discard().catch(() => undefined);
    throw error;
  } finally {
    converter?.close();
  }
}

async function decodeSong(trackId: string, title: string, maxFrames: number, deps: RenderDeps) {
  const blob = await deps.getBlob(trackId);
  if (!blob) throw new RenderError({ kind: 'missing', title });
  const decoded = await deps.decode(blob, maxFrames, RENDER_SAMPLE_RATE).catch(() => []);
  if (!decoded[0]?.length) throw new RenderError({ kind: 'undecodable', title });
  return decoded;
}

function assemble(timeline: Timeline, parts: readonly Blob[], channels: ChannelCount): Blob {
  const frameBytes = channels * BYTES_PER_SAMPLE;
  const format = { sampleRate: RENDER_SAMPLE_RATE, channels, bitsPerSample: BYTES_PER_SAMPLE * 8 };
  const body = timeline.segments.flatMap((segment) =>
    segment.kind === 'dance'
      ? [parts[segment.dance]!]
      : silence((segment.endFrame - segment.startFrame) * frameBytes, RENDER_SAMPLE_RATE * frameBytes),
  );
  return new Blob([wavHeader(format, timeline.totalFrames * frameBytes), ...body], { type: 'audio/wav' });
}

/** Repite un segundo de ceros en vez de reservar todo el descanso. */
function silence(bytes: number, secondBytes: number): Blob[] {
  const second = new Blob([new Uint8Array(Math.min(bytes, secondBytes))]);
  const whole = Array.from({ length: Math.floor(bytes / secondBytes) }, () => second);
  return [...whole, second.slice(0, bytes % secondBytes)];
}

/** Cancelar no espera a que termine la decodificación, que no se puede interrumpir. */
function abortable<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    signal.addEventListener('abort', abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}
