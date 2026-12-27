import { useState } from 'react';
import { PlaylistIcon } from './icons';

/** Portada de una playlist propia. Sin imagen, o si no se puede abrir, es gris. Decorativa: el nombre va al lado. */
export function PlaylistCover({ url, className = 'size-11' }: { url: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (url && url !== broken) {
    return <img src={url} alt="" draggable={false} onError={() => setBroken(url)} className={`artwork ${className}`} />;
  }
  return (
    <span aria-hidden="true" className={`artwork artwork-empty ${className}`}>
      <PlaylistIcon className="size-1/2" />
    </span>
  );
}
