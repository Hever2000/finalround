import type { DanceId } from './dances';

export type HomeItem = `dance:${DanceId}` | `playlist:${string}`;

/** Solo lo que se muestra, en orden. Sin nada guardado, Inicio muestra los diez bailes. */
export type HomeLayout = HomeItem[];

export const playlistItem = (id: string): HomeItem => `playlist:${id}`;

export function withoutPlaylists(layout: HomeLayout, ids: readonly string[]): HomeLayout {
  const removed = new Set<HomeItem>(ids.map(playlistItem));
  return layout.filter((item) => !removed.has(item));
}
