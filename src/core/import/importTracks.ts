import { AUDIO_FORMATS, type AudioFormat } from '@/domain/audioFormat';
import type { DanceId } from '@/domain/dances';
import { detectDance } from '@/domain/detectDance';
import type { Track } from '@/domain/track';
import { addToCollection, addTrack, findByFingerprint } from '../db';
import { createId } from '../id';
import { availableBytes, isQuotaError } from '../storage/storage';
import { fingerprintOf } from './fingerprint';
import { canPlay, openProblem, probeDuration, readTags, type AudioTags, type OpenProblem } from './metadata';
import { detectFormat } from './signature';

export type ImportFailure = 'unsupported' | 'video' | OpenProblem | 'noDuration' | 'duplicate' | 'quota' | 'unknown';

export type ImportResult =
  | { fileName: string; status: 'imported'; trackId: string; title: string; danceId: DanceId | null }
  | { fileName: string; status: 'failed'; reason: ImportFailure; existingTrackId?: string; /** Nombre del formato que no se pudo abrir. */ format?: string };

export interface ImportTarget {
  /** `null`: lo decide el título de cada canción. */
  danceId: DanceId | null;
  collectionId: string | null;
}

export interface ImportDeps {
  probeDuration(blob: Blob): Promise<number | null>;
  readTags(blob: Blob): Promise<AudioTags>;
  availableBytes(): Promise<number | null>;
  canPlay(format: AudioFormat): boolean;
}

const browserDeps: ImportDeps = { probeDuration, readTags, availableBytes, canPlay };

export function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').replaceAll('_', ' ').trim() || fileName;
}

async function importOne(file: File, target: ImportTarget, deps: ImportDeps): Promise<ImportResult> {
  const fileName = file.name;
  const fail = (reason: ImportFailure, formatName?: string): ImportResult =>
    ({ fileName, status: 'failed', reason, ...(formatName && { format: formatName }) });

  const format = await detectFormat(file);
  if (!format) return fail('unsupported');

  const fingerprint = await fingerprintOf(file);
  const existing = await findByFingerprint(fingerprint);
  if (existing) {
    // El audio ya está: alcanza con sumarlo a la carpeta elegida.
    if (target.collectionId) await addToCollection(target.collectionId, [existing.id]);
    return { fileName, status: 'failed', reason: 'duplicate', existingTrackId: existing.id };
  }

  const { name: formatName, mime } = AUDIO_FORMATS[format];
  const blob = file.slice(0, file.size, mime);
  // Antes que el espacio: a quien eligió un video no le sirve liberar lugar.
  const tags = await deps.readTags(blob);
  if (tags.video) return fail('video');

  const available = await deps.availableBytes();
  if (available !== null && available < file.size) return fail('quota');

  const durationSec = await deps.probeDuration(blob);
  if (durationSec === null) return fail(openProblem(format, deps.canPlay), formatName);
  // Sin duración no andan la barra de avance ni el armado de finales y rutinas.
  if (durationSec === Infinity) return fail('noDuration');

  const title = tags.title || titleFromFileName(fileName);
  const danceId = target.danceId ?? detectDance(title, fileName);
  const now = Date.now();
  const track: Track = {
    id: createId(),
    title,
    artist: tags.artist,
    album: tags.album,
    durationSec,
    mime,
    sizeBytes: file.size,
    danceId,
    favorite: false,
    bpm: null,
    bpmSource: null,
    fingerprint,
    createdAt: now,
    updatedAt: now,
  };
  await addTrack(track, blob, target.collectionId);
  return { fileName, status: 'imported', trackId: track.id, title, danceId };
}

/** Importa de a uno para acotar la memoria. Un archivo fallido no frena al resto. */
export async function importTracks(
  files: readonly File[],
  target: ImportTarget,
  onResult: (result: ImportResult) => void = () => undefined,
  deps: ImportDeps = browserDeps,
): Promise<ImportResult[]> {
  const results: ImportResult[] = [];
  for (const file of files) {
    let result: ImportResult;
    try {
      result = await importOne(file, target, deps);
    } catch (error) {
      result = { fileName: file.name, status: 'failed', reason: isQuotaError(error) ? 'quota' : 'unknown' };
    }
    results.push(result);
    onResult(result);
  }
  return results;
}
