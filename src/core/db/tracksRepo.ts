import type { DanceId } from '@/domain/dances';
import { organizableByTitle } from '@/domain/detectDance';
import { unclassifiedTracks } from '@/domain/library';
import type { BpmSource, Track, TrackEdit } from '@/domain/track';
import { countUse } from '../usage';
import { db } from './database';

type TracksListener = (trackIds: readonly string[]) => void;
const additionListeners = new Set<TracksListener>();
const deletionListeners = new Set<TracksListener>();
const editListeners = new Set<TracksListener>();

/** Avisa cuando el tema ya está guardado: lo que siga no puede afectar la importación. */
export function onTracksAdded(listener: TracksListener): () => void {
  additionListeners.add(listener);
  return () => additionListeners.delete(listener);
}

/** Avisa a quien tenga referencias a temas fuera de la base (por ejemplo, la cola). */
export function onTracksDeleted(listener: TracksListener): () => void {
  deletionListeners.add(listener);
  return () => deletionListeners.delete(listener);
}

/** Avisa a quien muestre datos ya leídos de un tema (por ejemplo, la pantalla bloqueada). */
export function onTracksEdited(listener: TracksListener): () => void {
  editListeners.add(listener);
  return () => editListeners.delete(listener);
}

export const listTracks = (): Promise<Track[]> => db.tracks.toArray();

export const getTrack = (id: string): Promise<Track | undefined> => db.tracks.get(id);

/** Temas de un baile. Las carpetas propias no intervienen: solo cuenta `danceId`. */
export const listTracksByDance = (danceId: DanceId): Promise<Track[]> =>
  db.tracks.where('danceId').equals(danceId).toArray();

export const findByFingerprint = (fingerprint: string): Promise<Track | undefined> =>
  db.tracks.where('fingerprint').equals(fingerprint).first();

export async function getAudioBlob(trackId: string): Promise<Blob | null> {
  return (await db.audioFiles.get(trackId))?.blob ?? null;
}

/** Metadatos, audio y pertenencia a la colección: se guarda todo o nada. */
export async function addTrack(track: Track, blob: Blob, collectionId: string | null): Promise<void> {
  await db.transaction('rw', db.tracks, db.audioFiles, db.collections, async () => {
    await db.audioFiles.add({ trackId: track.id, blob });
    await db.tracks.add(track);
    if (collectionId) {
      await db.collections
        .where('id')
        .equals(collectionId)
        .modify((collection) => {
          collection.trackIds.push(track.id);
          collection.updatedAt = Date.now();
        });
    }
  });
  for (const listener of additionListeners) listener([track.id]);
}

export async function updateTrack(id: string, edit: TrackEdit): Promise<void> {
  await db.tracks.update(id, { ...edit, updatedAt: Date.now() });
  for (const listener of editListeners) listener([id]);
}

export async function setDanceOf(ids: readonly string[], danceId: DanceId | null): Promise<void> {
  await db.tracks.where('id').anyOf([...ids]).modify({ danceId, updatedAt: Date.now() });
  for (const listener of editListeners) listener(ids);
}

/**
 * Manda a su baile lo que está sin clasificar y lo dice en el título. Lee y
 * escribe en la misma transacción: nunca toca un tema con baile o en una lista.
 */
export async function organizeByTitle(): Promise<{ moved: number; left: number }> {
  const [ids, left] = await db.transaction('rw', db.tracks, db.collections, async () => {
    const [tracks, collections] = await Promise.all([db.tracks.toArray(), db.collections.toArray()]);
    const dances = organizableByTitle(tracks, collections);
    const updatedAt = Date.now();
    await db.tracks.bulkUpdate([...dances].map(([key, danceId]) => ({ key, changes: { danceId, updatedAt } })));
    return [[...dances.keys()], unclassifiedTracks(tracks, collections).length - dances.size];
  });
  for (const listener of editListeners) listener(ids);
  if (ids.length > 0) countUse('organize');
  return { moved: ids.length, left };
}

export async function setTrackBpm(id: string, bpm: number, bpmSource: BpmSource): Promise<void> {
  await db.tracks.update(id, { bpm, bpmSource, updatedAt: Date.now() });
}

export async function setFavorite(id: string, favorite: boolean): Promise<void> {
  await db.tracks.update(id, { favorite, updatedAt: Date.now() });
  if (favorite) countUse('favorite');
}

export async function deleteTracks(ids: readonly string[]): Promise<void> {
  const removed = new Set(ids);
  await db.transaction('rw', db.tracks, db.audioFiles, db.covers, db.collections, async () => {
    await db.collections
      .where('trackIds')
      .anyOf([...ids])
      .distinct()
      .modify((collection) => {
        collection.trackIds = collection.trackIds.filter((id) => !removed.has(id));
        collection.updatedAt = Date.now();
      });
    await db.audioFiles.bulkDelete([...ids]);
    await db.covers.bulkDelete([...ids]);
    await db.tracks.bulkDelete([...ids]);
  });
  for (const listener of deletionListeners) listener(ids);
}
