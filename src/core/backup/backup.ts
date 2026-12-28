import { backupFileName, createManifest, parseManifest, type BackupManifest } from '@/domain/backup';
import { dayOf } from '@/domain/calendar';
import type { Profile } from '@/domain/profile';
import type { Track } from '@/domain/track';
import { addTrack, findByFingerprint, getAudioBlob, mergeLibrary, readLibrary, type PlaylistCoverRow } from '../db';
import { availableBytes, isQuotaError } from '../storage/storage';
import { crc32, createZip, MAX_ZIP_BYTES, readZip, type StoredEntry, type ZipEntry } from './zip';

export type BackupFailure =
  /** No es una copia de FinalRound, o llegó cortada. */
  | 'invalid'
  /** La hizo una versión más nueva de la app. */
  | 'newer'
  | 'quota';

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
  /** Están en una parte que no se eligió. */
  missing: number;
}

type Progress = (done: number, total: number) => void;

const MANIFEST = 'finalround.json';
const PHOTO = 'perfil';
const COVERS = 'portadas';
/** Lugar de sobra para los datos, que son texto, dentro de un ZIP al máximo. */
const MARGIN_BYTES = 100_000_000;

type SavedTrack = BackupManifest['tracks'][number];

export interface Backup {
  files: File[];
  /** Títulos de las canciones que quedaron afuera, porque su audio falta o no se puede leer. */
  skipped: string[];
}

/** `null`: no se puede leer. La suma de control obliga a leerlo entero, así que se sabe antes de armar la copia. */
async function toEntry(name: string, blob: Blob): Promise<ZipEntry | null> {
  try {
    return { name, blob, crc: await crc32(blob) };
  } catch {
    return null;
  }
}

/**
 * La biblioteca entera, sin cargar la música en memoria. Con más de `partBytes`
 * de audio va en varias partes: cada una es un ZIP completo, con todos los datos
 * y un tramo de la música, así que ninguna depende de las demás. Lo que no se
 * puede leer queda afuera: no puede impedir que se copie el resto.
 */
export async function createBackup(partBytes = MAX_ZIP_BYTES - MARGIN_BYTES, onProgress: Progress = () => undefined): Promise<Backup> {
  const { tracks, profile, covers, ...library } = await readLibrary();
  const used = new Set<string>();
  const saved: SavedTrack[] = [];
  const skipped: string[] = [];
  const parts: ZipEntry[][] = [[]];
  let bytes = 0;
  onProgress(0, tracks.length);
  for (const [index, track] of tracks.entries()) {
    const blob = await getAudioBlob(track.id).catch(() => null);
    const song = blob && (await toEntry(`musica/${backupFileName(track, used)}`, blob));
    onProgress(index + 1, tracks.length);
    if (!song) {
      skipped.push(track.title);
      continue;
    }
    saved.push({ ...track, file: song.name });
    if (bytes > 0 && bytes + song.blob.size > partBytes) {
      parts.push([]);
      bytes = 0;
    }
    parts.at(-1)!.push(song);
    bytes += song.blob.size;
  }
  // Una copia sin música parecería buena.
  if (tracks.length > 0 && saved.length === 0) throw new Error('No se pudo leer ninguna canción');

  const photo = profile?.photo ? await toEntry(PHOTO, profile.photo) : null;
  const images: { playlistId: string; entry: ZipEntry }[] = [];
  for (const [index, { playlistId, image }] of covers.entries()) {
    const entry = await toEntry(`${COVERS}/${index + 1}`, image);
    if (entry) images.push({ playlistId, entry });
  }

  const createdAt = Date.now();
  const manifest = createManifest({
    ...library,
    createdAt,
    tracks: saved,
    playlistCovers: images.map(({ playlistId, entry: { name, blob } }) => ({ playlistId, file: name, mime: blob.type })),
    profile: profile && { ...profile, photo: photo && { file: PHOTO, mime: photo.blob.type } },
  });
  const common: ZipEntry[] = [{ name: MANIFEST, blob: new Blob([JSON.stringify(manifest)]) }];
  if (photo) common.push(photo);
  common.push(...images.map(({ entry }) => entry));

  const files: File[] = [];
  for (const [index, songs] of parts.entries()) {
    const zip = await createZip([...songs, ...common]);
    const suffix = parts.length > 1 ? `-${index + 1}de${parts.length}` : '';
    files.push(new File([zip], `FinalRound-${dayOf(createdAt)}${suffix}.zip`, { type: 'application/zip' }));
  }
  return { files, skipped };
}

type RestoredListener = () => void;
const restoredListeners = new Set<RestoredListener>();

/** Avisa a quien tenga en memoria algo que la copia pudo cambiar. */
export function onBackupRestored(listener: RestoredListener): () => void {
  restoredListeners.add(listener);
  return () => restoredListeners.delete(listener);
}

const isIntact = async ({ blob, crc }: StoredEntry): Promise<boolean> => (await crc32(blob)) === crc;

interface OpenBackup {
  manifest: BackupManifest;
  entries: Map<string, StoredEntry>;
}

async function openBackup(file: Blob): Promise<OpenBackup> {
  const entries = await readZip(file);
  const stored = entries?.get(MANIFEST);
  if (!entries || !stored || !(await isIntact(stored))) throw new BackupError('invalid');
  const manifest = parseManifest(await stored.blob.text());
  if (typeof manifest === 'string') throw new BackupError(manifest);
  return { manifest, entries };
}

async function readImage({ entries }: OpenBackup, { file, mime }: { file: string; mime: string }): Promise<Blob | null> {
  const stored = entries.get(file);
  return stored && (await isIntact(stored)) ? stored.blob.slice(0, stored.blob.size, mime) : null;
}

async function readProfile(backup: OpenBackup): Promise<Profile | null> {
  const { profile } = backup.manifest;
  return profile && { ...profile, photo: profile.photo && (await readImage(backup, profile.photo)) };
}

/** Una dañada se saltea: la playlist queda con la portada gris. */
async function readCovers(backup: OpenBackup): Promise<PlaylistCoverRow[]> {
  const rows: PlaylistCoverRow[] = [];
  for (const cover of backup.manifest.playlistCovers) {
    const image = await readImage(backup, cover);
    if (image) rows.push({ playlistId: cover.playlistId, image, updatedAt: Date.now() });
  }
  return rows;
}

interface StoredSong {
  track: Track;
  audio: StoredEntry[];
}

/** Cada canción una sola vez, con todos los lugares donde está su audio. */
function songsOf(backups: readonly OpenBackup[]): StoredSong[] {
  const songs = new Map<string, StoredSong>();
  for (const { manifest, entries } of backups) {
    // Los Highlights se vuelven a buscar: cada navegador decodifica con un corrimiento propio.
    for (const { file, highlights: _, ...track } of manifest.tracks) {
      const song: StoredSong = songs.get(track.fingerprint) ?? { track, audio: [] };
      // Hasta la 0.8.1, un emoji partido quedaba en los datos, pero el ZIP lo guardaba como U+FFFD.
      const stored = entries.get(file) ?? entries.get(file.replace(/\p{Cs}/gu, '\uFFFD'));
      if (stored) song.audio.push(stored);
      songs.set(track.fingerprint, song);
    }
  }
  return [...songs.values()];
}

/** Con qué id está en este dispositivo cada canción de la copia. */
async function currentIds({ tracks }: BackupManifest): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const { id, fingerprint } of tracks) {
    const current = await findByFingerprint(fingerprint);
    if (current) ids.set(id, current.id);
  }
  return ids;
}

/**
 * Suma una copia, entera o en partes, a lo que haya. Las canciones se guardan de
 * a una: si se corta, alcanza con repetirla, porque reconoce por su huella las
 * que ya entraron. Las listas van al final, con todas las canciones en su lugar.
 */
export async function restoreBackup(
  files: readonly Blob[],
  onProgress: Progress = () => undefined,
  available: () => Promise<number | null> = availableBytes,
): Promise<RestoreSummary> {
  const backups: OpenBackup[] = [];
  for (const file of files) backups.push(await openBackup(file));
  // Puede haber partes de dos copias: ante la duda vale la última.
  backups.sort((a, b) => b.manifest.createdAt - a.manifest.createdAt);

  const songs = songsOf(backups);
  onProgress(0, songs.length);
  const present = new Set<string>();
  let needed = 0;
  for (const { track, audio } of songs) {
    if (await findByFingerprint(track.fingerprint)) present.add(track.fingerprint);
    else needed += audio[0]?.blob.size ?? 0;
  }
  const free = await available();
  if (free !== null && free < needed) throw new BackupError('quota');

  const summary: RestoreSummary = { added: 0, existing: present.size, damaged: 0, missing: 0 };
  try {
    for (const [index, { track, audio }] of songs.entries()) {
      if (!present.has(track.fingerprint)) summary[await restoreSong(track, audio)] += 1;
      onProgress(index + 1, songs.length);
    }
    const merged = new Set<number>();
    for (const backup of backups) {
      // Todas las partes de una copia llevan los mismos datos.
      if (merged.has(backup.manifest.createdAt)) continue;
      merged.add(backup.manifest.createdAt);
      const images = { profile: await readProfile(backup), covers: await readCovers(backup) };
      await mergeLibrary(backup.manifest, images, await currentIds(backup.manifest));
    }
  } catch (error) {
    throw isQuotaError(error) ? new BackupError('quota') : error;
  }
  for (const listener of restoredListeners) listener();
  return summary;
}

async function restoreSong(track: Track, audio: readonly StoredEntry[]): Promise<'added' | 'damaged' | 'missing'> {
  if (audio.length === 0) return 'missing';
  for (const stored of audio) {
    if (!(await isIntact(stored))) continue;
    await addTrack(track, stored.blob.slice(0, stored.blob.size, track.mime), null);
    return 'added';
  }
  return 'damaged';
}
