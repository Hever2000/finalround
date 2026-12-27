import { liveQuery } from 'dexie';
import { useEffect } from 'react';
import { create } from 'zustand';
import { listPlaylistCovers, type PlaylistCoverRow } from '@/core/db';

interface CoverUrl {
  url: string;
  updatedAt: number;
}

/** Son pocas y las eligió la persona: quedan todas a mano, y ninguna pantalla parpadea al volver. */
const useCovers = create<{ urls: ReadonlyMap<string, CoverUrl> }>(() => ({ urls: new Map() }));
let watching = false;

function show(rows: readonly PlaylistCoverRow[]): void {
  const previous = useCovers.getState().urls;
  const urls = new Map(
    rows.map(({ playlistId, image, updatedAt }) => {
      const known = previous.get(playlistId);
      // Una portada que no cambió conserva su dirección: si no, se volvería a cargar.
      return [playlistId, known?.updatedAt === updatedAt ? known : { url: URL.createObjectURL(image), updatedAt }];
    }),
  );
  useCovers.setState({ urls });
  for (const [id, { url }] of previous) if (urls.get(id)?.url !== url) URL.revokeObjectURL(url);
}

/** Desde la primera portada que se muestra y mientras la app esté abierta. */
function watch(): void {
  if (watching) return;
  watching = true;
  liveQuery(listPlaylistCovers).subscribe({
    next: show,
    // Sin poder leerlas se ven grises: no merece un aviso.
    error: () => (watching = false),
  });
}

/** Dirección de la portada elegida. `null`: la gris. */
export function usePlaylistCover(playlistId: string): string | null {
  useEffect(watch, []);
  return useCovers(({ urls }) => urls.get(playlistId)?.url ?? null);
}
