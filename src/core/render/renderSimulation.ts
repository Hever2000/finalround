import { buildTimeline, type Timeline } from '@/domain/timeline';
import { BUILTIN_SOUNDS, type BuiltinSoundId } from '@/domain/restSound';
import type { HighlightMarks, HighlightNumber } from '@/domain/highlights';
import { endAfterHighlight, totalSeconds, type RestSound } from '@/domain/simulation';
import { WAV_HEADER_BYTES, wavHeader } from '../audio/wav';
import { addRenderPart, deleteRenderParts, getAudioBlob, listRenderParts } from '../db';
import { findHighlights } from '../highlights';
import { createId } from '../id';
import { availableBytes, isQuotaError } from '../storage/storage';
import { decodeStart } from './decode';
import type { ChannelCount } from './pcm';
import { createPcmConverter, type PcmConverter } from './pcmConverter';
import { holdRenderLock } from './renderLock';
import { getBuiltinSound } from './sounds';

export const RENDER_SAMPLE_RATE = 44_100;
const BYTES_PER_SAMPLE = 2;
/** Lugar que se deja libre además del render. */
const SPACE_MARGIN_BYTES = 10_000_000;
/** Cuánto tarda en bajar un sonido más largo que el descanso; nunca más de la mitad. */
const REST_FADE_SEC = 3;

export interface RenderSong {
  trackId: string;
  title: string;
  /** Lo que se pidió para el baile. */
  durationSec: number;
  /** Lo que se espera que suene: menos, si la canción es corta. */
  playsSec: number;
  /** Dónde empieza el fade. Si no está, termina junto con el baile. */
  fadeFromSec?: number;
  /** Falta analizarla: termina con este Highlight si se lo reconoce. */
  pendingHighlight?: HighlightNumber;
}

export interface RenderRequest {
  songs: readonly RenderSong[];
  fadeSec: number;
  restSec: number;
  restSound: RestSound;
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
  /** No se pudo leer el sonido elegido: los descansos quedaron mudos. */
  restSoundFailed: boolean;
  /** Borra los temporales. El blob los usa: llamar solo al terminar de reproducir. */
  discard(): Promise<void>;
}

export interface RenderDeps {
  getBlob(trackId: string): Promise<Blob | null>;
  getSound(id: BuiltinSoundId): Promise<Blob | null>;
  /** `null`: no se reconocen, y la canción termina como venía pedida. */
  findHighlights(trackId: string): Promise<HighlightMarks | null>;
  decode(blob: Blob, maxFrames: number, sampleRate: number, signal: AbortSignal): Promise<Float32Array<ArrayBuffer>[]>;
  createConverter(): PcmConverter;
  availableBytes(): Promise<number | null>;
}

const browserDeps: RenderDeps = {
  getBlob: getAudioBlob,
  getSound: getBuiltinSound,
  findHighlights,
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
 * Arma la simulación completa en un solo WAV, con fades y descansos grabados.
 * Un tema por vez: cinco decodificados juntos cierran la app en iOS.
 */
export async function renderSimulation(
  planned: RenderRequest,
  signal: AbortSignal,
  onProgress: (progress: RenderProgress) => void = () => undefined,
  deps: RenderDeps = browserDeps,
): Promise<RenderedSimulation> {
  const request = await settleEndings(planned, signal, deps);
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

/** Una canción recién importada puede no estar analizada: se hace acá, y nadie tiene que esperar para tocar «Iniciar». */
async function settleEndings(request: RenderRequest, signal: AbortSignal, deps: RenderDeps): Promise<RenderRequest> {
  const songs: RenderSong[] = [];
  for (const song of request.songs) {
    const marks = song.pendingHighlight ? await abortable(signal, deps.findHighlights(song.trackId).catch(() => null)) : null;
    if (!marks) songs.push(song);
    else {
      const ending = endAfterHighlight(marks, song.pendingHighlight!);
      songs.push({ ...song, ...ending, playsSec: ending.durationSec });
    }
  }
  return { ...request, songs };
}

/** Cuánto dura el fade de una canción ya decodificada, que puede terminar antes de completarlo. */
function fadeFramesOf({ fadeFromSec }: RenderSong, frames: number, fadeSec: number): number {
  const fade = toFrames(fadeSec);
  return fadeFromSec === undefined ? fade : Math.max(0, Math.min(fade, frames - toFrames(fadeFromSec)));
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
    const restFrames = toFrames(request.restSec);
    const hasRestSound = request.restSound.kind !== 'silence' && restFrames > 0 && request.songs.length > 1;
    const steps = request.songs.length + (hasRestSound ? 1 : 0);
    for (const [song, item] of request.songs.entries()) {
      const { trackId, title, durationSec } = item;
      const report = (fraction: number) => onProgress({ song, done: (song + fraction) / steps });
      report(0);
      const decoded = await abortable(signal, decodeSong(trackId, title, toFrames(durationSec), signal, deps));
      const frames = decoded[0]!.length;
      danceFrames.push(frames);
      report(0.6);
      const pcm = await abortable(
        signal,
        converter.convert({ channels: decoded, outputChannels: channels, fadeFrames: fadeFramesOf(item, frames, request.fadeSec) }),
      );
      report(0.8);
      await abortable(signal, addRenderPart({ renderId, index: song, blob: new Blob([pcm]) }));
      report(1);
    }
    let restSoundFailed = false;
    if (hasRestSound) {
      const decoded = await abortable(signal, decodeRestSound(request.restSound, restFrames, signal, deps));
      restSoundFailed = decoded === null;
      if (decoded) {
        const pcm = await abortable(signal, converter.convert({ ...decoded, outputChannels: channels }));
        await abortable(signal, addRenderPart({ renderId, index: request.songs.length, blob: new Blob([pcm]) }));
      }
      onProgress({ song: request.songs.length - 1, done: 1 });
    }
    // Releídos de la base: el navegador puede servirlos desde el disco.
    const parts = await abortable(signal, listRenderParts(renderId));
    const timeline = buildTimeline(danceFrames, restFrames, RENDER_SAMPLE_RATE);
    return { blob: assemble(timeline, parts, channels), timeline, channels, restSoundFailed, discard };
  } catch (error) {
    await discard().catch(() => undefined);
    throw error;
  } finally {
    converter?.close();
  }
}

async function decodeSong(trackId: string, title: string, maxFrames: number, signal: AbortSignal, deps: RenderDeps) {
  const blob = await deps.getBlob(trackId);
  signal.throwIfAborted();
  if (!blob) throw new RenderError({ kind: 'missing', title });
  const decoded = await deps.decode(blob, maxFrames, RENDER_SAMPLE_RATE, signal).catch(() => []);
  // Cancelada no es ilegible.
  signal.throwIfAborted();
  if (!decoded[0]?.length) throw new RenderError({ kind: 'undecodable', title });
  return decoded;
}

/** Un adorno no justifica perder la final: si falta o no se puede leer, `null`. */
async function decodeRestSound(sound: RestSound, restFrames: number, signal: AbortSignal, deps: RenderDeps) {
  if (sound.kind === 'silence') return null;
  try {
    const blob = await (sound.kind === 'builtin' ? deps.getSound(sound.id) : deps.getBlob(sound.trackId));
    signal.throwIfAborted();
    if (!blob) return null;
    // Una muestra de más alcanza para saber si no entra en el descanso.
    const decoded = await deps.decode(blob, restFrames + 1, RENDER_SAMPLE_RATE, signal);
    if (!decoded[0]?.length) return null;
    const gain = sound.kind === 'builtin' ? (BUILTIN_SOUNDS.find(({ id }) => id === sound.id)?.gain ?? 1) : 1;
    if (gain !== 1) for (const channel of decoded) channel.forEach((sample, frame) => (channel[frame] = sample * gain));
    const longer = decoded[0].length > restFrames;
    return {
      channels: longer ? decoded.map((channel) => channel.subarray(0, restFrames)) : decoded,
      fadeFrames: longer ? Math.min(toFrames(REST_FADE_SEC), Math.floor(restFrames / 2)) : 0,
    };
  } catch {
    signal.throwIfAborted();
    return null;
  }
}

/** `parts`: un tramo por baile y, si lo hay, el sonido que se repite en cada descanso. */
function assemble(timeline: Timeline, parts: readonly Blob[], channels: ChannelCount): Blob {
  const frameBytes = channels * BYTES_PER_SAMPLE;
  const format = { sampleRate: RENDER_SAMPLE_RATE, channels, bitsPerSample: BYTES_PER_SAMPLE * 8 };
  const dances = timeline.segments.filter(({ kind }) => kind === 'dance').length;
  const restSound = parts[dances];
  const body = timeline.segments.flatMap((segment) => {
    if (segment.kind === 'dance') return [parts[segment.dance]!];
    const bytes = (segment.endFrame - segment.startFrame) * frameBytes;
    const quiet = silence(bytes - (restSound?.size ?? 0), RENDER_SAMPLE_RATE * frameBytes);
    return restSound ? [restSound, ...quiet] : quiet;
  });
  return new Blob([wavHeader(format, timeline.totalFrames * frameBytes), ...body], { type: 'audio/wav' });
}

/** Repite un segundo de ceros en vez de reservar todo el descanso. */
function silence(bytes: number, secondBytes: number): Blob[] {
  const second = new Blob([new Uint8Array(Math.min(bytes, secondBytes))]);
  const whole = Array.from({ length: Math.floor(bytes / secondBytes) }, () => second);
  return [...whole, second.slice(0, bytes % secondBytes)];
}

/** Si el borrado falla, los restos se limpian al abrir la app. */
export function discardQuietly(render: RenderedSimulation): void {
  void render.discard().catch(() => undefined);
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
