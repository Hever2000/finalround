import { moveInArray } from './collection';
import { DANCES, dancesOf, isDanceId, type DanceId } from './dances';

export type HomeItem = `dance:${DanceId}` | `playlist:${string}`;

/** Solo lo que se muestra, en orden. Sin nada guardado, Inicio muestra los diez bailes. */
export type HomeLayout = HomeItem[];

const DANCE = 'dance:';
const PLAYLIST = 'playlist:';

export const danceItem = (id: DanceId): HomeItem => `${DANCE}${id}`;
export const playlistItem = (id: string): HomeItem => `${PLAYLIST}${id}`;

/** Qué es cada elemento, o `null` si no se reconoce. */
export function parseHomeItem(item: unknown): { danceId: DanceId } | { playlistId: string } | null {
  if (typeof item !== 'string') return null;
  if (item.startsWith(DANCE)) {
    const danceId = item.slice(DANCE.length);
    return isDanceId(danceId) ? { danceId } : null;
  }
  return item.startsWith(PLAYLIST) && item.length > PLAYLIST.length ? { playlistId: item.slice(PLAYLIST.length) } : null;
}

/**
 * Los diez bailes como se los ve antes de cambiar nada. En el teléfono, Latin y
 * Standard son dos columnas y se leen alternados; en pantallas anchas, uno
 * después del otro.
 */
export function defaultLayout(wide: boolean): HomeLayout {
  if (wide) return DANCES.map(({ id }) => danceItem(id));
  const standard = dancesOf('standard');
  return dancesOf('latin').flatMap(({ id }, row) => [danceItem(id), danceItem(standard[row]!.id)]);
}

/** Lo guardado, sin repetidos ni nada que ya no exista. `null`: no hay nada guardado, o no se puede leer. */
export function readLayout(saved: unknown, playlistIds: Iterable<string>): HomeLayout | null {
  if (!Array.isArray(saved)) return null;
  const present = new Set(playlistIds);
  return [...new Set<HomeItem>(saved)].filter((item) => {
    const parsed = parseHomeItem(item);
    return parsed !== null && ('danceId' in parsed || present.has(parsed.playlistId));
  });
}

export const showItem = (layout: HomeLayout, item: HomeItem): HomeLayout => (layout.includes(item) ? layout : [...layout, item]);
export const hideItem = (layout: HomeLayout, item: HomeItem): HomeLayout => layout.filter((other) => other !== item);

/** Lleva `item` al lugar de `target`. Por elemento y no por posición: la lista pudo cambiar mientras se arrastraba. */
export function moveItem(layout: HomeLayout, item: HomeItem, target: HomeItem): HomeLayout {
  const to = layout.indexOf(target);
  return to < 0 ? layout : moveInArray(layout, layout.indexOf(item), to);
}

export function withoutPlaylists(layout: HomeLayout, ids: readonly string[]): HomeLayout {
  if (!Array.isArray(layout)) return layout;
  const removed = new Set<HomeItem>(ids.map(playlistItem));
  return layout.filter((item) => !removed.has(item));
}
