import { backupFileName, createManifest, parseManifest, type BackupManifest } from '@/domain/backup';
import { dayOf } from '@/domain/calendar';
import type { Profile } from '@/domain/profile';
import { addTrack, findByFingerprint, getAudioBlob, mergeLibrary, readLibrary } from '../db';
import { availableBytes, isQuotaError } from '../storage/storage';
import { crc32, createZip, MAX_ZIP_BYTES, readZip, type StoredEntry, type ZipEntry } from './zip';

export type BackupFailure =
  /** No es una copia de FinalRound, o llegó cortada. */
  | 'invalid'
  /** La hizo una versión más nueva de la app. */
  | 'newer'
  | 'quota'
  /** Más de 4 GB: no entra en un ZIP común. */
  | 'tooLarge';

export class BackupError extends Error {
  constructor(readonly reason: BackupFailure) {
    super(reason);
    this.name = 'BackupError';
  }
}

export interface RestoreSummary {
  added: number;
  existing: number;
  /** Su audio no coincide con el que se guardó. */
  damaged: number;
}

type Progress = (done: number, total: number) => void;

const MANIFEST = 'finalround.json';
const PHOTO = 'perfil';
/** Lugar de sobra para el índice y los datos, que son texto. */
const MARGIN_BYTES = 50_000_000;

/** La biblioteca entera en un archivo, sin cargar la música en memoria. */
export async function createBackup(onProgress: Progress = () => undefined): Promise<File> {
  const { tracks, profile, ...library } = await readLibrary();
  const used = new Set<string>();
  const saved: BackupManifest['tracks'] = [];
  const entries: ZipEntry[] = [];
  let bytes = 0;
  for (const track of tracks) {
    const blob = await getAudioBlob(track.id);
    // Sin audio no hay nada que recuperar.
    if (!blob) continue;
    const file = `musica/${backupFileName(track, used)}`;
    saved.push({ ...track, file });
    entries.push({ name: file, blob });
    bytes += blob.size;
  }
  if (bytes > MAX_ZIP_BYTES - MARGIN_BYTES) throw new BackupError('tooLarge');

  const photo = profile?.photo ?? null;
  const createdAt = Date.now();
  const manifest = createManifest({
    ...library,
    createdAt,
    tracks: saved,
    profile: profile && { ...profile, photo: photo && { file: PHOTO, mime: photo.type } },
  });
  if (photo) entries.push({ name: PHOTO, blob: photo });
  entries.push({ name: MANIFEST, blob: new Blob([JSON.stringify(manifest)]) });

  onProgress(0, saved.length);
  const zip = await createZip(entries, (done) => {
    if (done <= saved.length) onProgress(done, saved.length);
  });
  return new File([zip], `FinalRound-${dayOf(createdAt)}.zip`, { type: 'application/zip' });
}

type RestoredListener = () => void;
const restoredListeners = new Set<RestoredListener>();

/** Avisa a quien tenga en memoria algo que la copia pudo cambiar. */
export function onBackupRestored(listener: RestoredListener): () => void {
  restoredListeners.add(listener);
  return () => restoredListeners.delete(listener);
}

const isIntact = async ({ blob, crc }: StoredEntry): Promise<boolean> => (await crc32(blob)) === crc;

async function openBackup(file: Blob): Promise<{ manifest: BackupManifest; entries: Map<string, StoredEntry> }> {
  const entries = await readZip(file);
  const stored = entries?.get(MANIFEST);
  if (!entries || !stored || !(await isIntact(stored))) throw new BackupError('invalid');
  const manifest = parseManifest(await stored.blob.text());
  if (typeof manifest === 'string') throw new BackupError(manifest);
  return { manifest, entries };
}

async function readProfile({ profile }: BackupManifest, entries: Map<string, StoredEntry>): Promise<Profile | null> {
  if (!profile) return null;
  const photo = profile.photo && entries.get(profile.photo.file);
  const blob = photo && (await isIntact(photo)) ? photo.blob : null;
  return { ...profile, photo: blob && blob.slice(0, blob.size, profile.photo!.mime) };
}

/**
 * Suma una copia a lo que haya. Las canciones se guardan de a una: si se corta,
 * alcanza con repetirla, porque reconoce por su huella las que ya entraron.
 */
export async function restoreBackup(
  file: Blob,
  onProgress: Progress = () => undefined,
  available: () => Promise<number | null> = availableBytes,
): Promise<RestoreSummary> {
  const { manifest, entries } = await openBackup(file);
  const total = manifest.tracks.length;
  onProgress(0, total);

  const ids = new Map<string, string>();
  for (const { id, fingerprint } of manifest.tracks) {
    const current = await findByFingerprint(fingerprint);
    if (current) ids.set(id, current.id);
  }
  const needed = manifest.tracks.reduce((sum, track) => sum + (ids.has(track.id) ? 0 : (entries.get(track.file)?.blob.size ?? 0)), 0);
  const free = await available();
  if (free !== null && free < needed) throw new BackupError('quota');

  const summary: RestoreSummary = { added: 0, existing: ids.size, damaged: 0 };
  try {
    for (const [index, { file: name, ...track }] of manifest.tracks.entries()) {
      const stored = entries.get(name);
      if (!ids.has(track.id)) {
        if (stored && (await isIntact(stored))) {
          await addTrack(track, stored.blob.slice(0, stored.blob.size, track.mime), null);
          summary.added += 1;
        } else {
          summary.damaged += 1;
        }
      }
      onProgress(index + 1, total);
    }
    await mergeLibrary(manifest, await readProfile(manifest, entries), ids);
  } catch (error) {
    throw isQuotaError(error) ? new BackupError('quota') : error;
  }
  for (const listener of restoredListeners) listener();
  return summary;
}
