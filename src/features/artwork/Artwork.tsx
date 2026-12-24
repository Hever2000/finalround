import { useCallback, useState, useSyncExternalStore } from 'react';
import type { Track } from '@/domain/track';
import { DanceLogo } from '@/ui/DanceLogo';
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
  const url = useSyncExternalStore(subscribe, () => (id ? coverUrl(id, size) : null));
  const [broken, setBroken] = useState<string | null>(null);
  if (!url || url === broken) return <DanceLogo danceId={track?.danceId ?? null} className={className} />;
  return <img src={url} alt="" draggable={false} data-cover="" onError={() => setBroken(url)} className={`artwork ${className}`} />;
}
