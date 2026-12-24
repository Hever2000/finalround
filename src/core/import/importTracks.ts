import type { DanceId } from '@/domain/dances';
import { detectDance } from '@/domain/detectDance';
import type { Track } from '@/domain/track';
import { addToCollection, addTrack, findByFingerprint } from '../db';
import { createId } from '../id';
import { availableBytes, isQuotaError } from '../storage/storage';
import { fingerprintOf } from './fingerprint';
import { probeDuration, readTags, type AudioTags } from './metadata';
import { detectFormat, MIME_BY_FORMAT } from './signature';

export type ImportFailure = 'unsupported' | 'corrupt' | 'duplicate' | 'quota' | 'unknown';

export type ImportResult =
  | { fileName: string; status: 'imported'; trackId: string; title: string; danceId: DanceId | null }
  | { fileName: string; status: 'failed'; reason: ImportFailure; existingTrackId?: string };

export interface ImportTarget {
  /** `null`: lo decide el título de cada canción. */
  danceId: DanceId | null;
  collectionId: string | null;
}

export interface ImportDeps {
  probeDuration(blob: Blob): Promise<number | null>;
  readTags(blob: Blob): Promise<AudioTags>;
  availableBytes(): Promise<number | null>;
}

const browserDeps: ImportDeps = { probeDuration, readTags, availableBytes };

export function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').replaceAll('_', ' ').trim() || fileName;
}

async function importOne(file: File, target: ImportTarget, deps: ImportDeps): Promise<ImportResult> {
  const fileName = file.name;
  const fail = (reason: ImportFailure): ImportResult => ({ fileName, status: 'failed', reason });

  const format = await detectFormat(file);
  if (!format) return fail('unsupported');

  const fingerprint = await fingerprintOf(file);
  const existing = await findByFingerprint(fingerprint);
  if (existing) {
    // El audio ya está: alcanza con sumarlo a la carpeta elegida.
    if (target.collectionId) await addToCollection(target.collectionId, [existing.id]);
    return { fileName, status: 'failed', reason: 'duplicate', existingTrackId: existing.id };
  }

  const available = await deps.availableBytes();
  if (available !== null && available < file.size) return fail('quota');

  const mime = MIME_BY_FORMAT[format];
  const blob = file.slice(0, file.size, mime);
  const durationSec = await deps.probeDuration(blob);
  if (durationSec === null) return fail('corrupt');

  const tags = await deps.readTags(blob);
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
