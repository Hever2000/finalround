import { useCallback, useState, useSyncExternalStore } from 'react';
import { logoUrl } from '@/domain/logos';
import type { Track } from '@/domain/track';
import { coverUrl, watchCover, type CoverSize } from './coverCache';

const nothing = () => () => undefined;

interface ArtworkProps {
  /** Sin tema (por ejemplo, uno eliminado) se ve el logo neutro. */
  track: Pick<Track, 'id' | 'danceId'> | null | undefined;
  size?: CoverSize;
  className?: string;
}

/** La tapa del archivo si la tiene; si no, el logo del baile, que cambia con él. Decorativa. */
export function Artwork({ track, size = 'thumb', className = 'size-10' }: ArtworkProps) {
  const id = track?.id;
  const subscribe = useCallback((listener: () => void) => (id ? watchCover(id, size, listener) : nothing()), [id, size]);
  // Mientras se lee la pedida sirve la del otro tamaño, que suele estar a mano al pasar de la barra al reproductor.
  const url = useSyncExternalStore(subscribe, () => (id ? (coverUrl(id, size) ?? coverUrl(id, size === 'thumb' ? 'image' : 'thumb')) : null));
  const [broken, setBroken] = useState<string | null>(null);
  const cover = url === broken ? null : url;
  // Siempre el mismo <img>: si se reemplazara al llegar la tapa, el navegador cortaría la transición que lo está animando.
  return (
    <img
      src={cover ?? logoUrl(track?.danceId ?? null)}
      alt=""
      draggable={false}
      onError={() => setBroken(cover)}
      className={`artwork ${className}`}
    />
  );
}
