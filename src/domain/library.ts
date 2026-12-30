import type { Collection } from './collection';
import type { DanceId } from './dances';
import type { Track } from './track';

/** Minúsculas, sin diacríticos y con un solo apóstrofo: el teclado del iPhone puede escribir ’ en lugar de '. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[’‘ʼ`´]/g, "'")
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

export function searchTracks(tracks: readonly Track[], query: string): Track[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...tracks];
  return tracks.filter((track) => {
    const haystack = normalizeText(`${track.title} ${track.artist} ${track.album}`);
    return words.every((word) => haystack.includes(word));
  });
}

/** Uno solo: `localeCompare` con opciones crea otro en cada comparación, y son miles por lista. */
const titleOrder = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export function sortByTitle(tracks: readonly Track[]): Track[] {
  return tracks.toSorted((a, b) => titleOrder.compare(a.title, b.title));
}

/** Por fecha de importación, las más nuevas primero. */
export function sortByImport(tracks: readonly Track[]): Track[] {
  return tracks.toSorted((a, b) => b.createdAt - a.createdAt);
}

/** Cada playlist con `trackIds` como se ve: por fecha de importación o, si se eligió, en su orden propio. */
export function orderCollections(tracks: readonly Track[], collections: readonly Collection[]): Collection[] {
  const byImport = sortByImport(tracks).map(({ id }) => id);
  return collections.map((collection) => {
    if (collection.sort === 'manual') return collection;
    const own = new Set(collection.trackIds);
    return { ...collection, trackIds: byImport.filter((id) => own.has(id)) };
  });
}

export function tracksOfDance(tracks: readonly Track[], danceId: DanceId): Track[] {
  return tracks.filter((track) => track.danceId === danceId);
}

/** Sin baile y fuera de toda carpeta o playlist: lo que falta ordenar. */
export function unclassifiedTracks(tracks: readonly Track[], collections: readonly Collection[]): Track[] {
  const organized = new Set(collections.flatMap((collection) => collection.trackIds));
  return tracks.filter((track) => track.danceId === null && !organized.has(track.id));
}

export function tracksOfCollection(tracks: readonly Track[], collection: Collection): Track[] {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  return collection.trackIds.flatMap((id) => byId.get(id) ?? []);
}

export function countByDance(tracks: readonly Track[]): Partial<Record<DanceId, number>> {
  const counts: Partial<Record<DanceId, number>> = {};
  for (const { danceId } of tracks) {
    if (danceId) counts[danceId] = (counts[danceId] ?? 0) + 1;
  }
  return counts;
}
