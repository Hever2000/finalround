import type { DanceId } from '@/domain/dances';

/**
 * Logo de un baile, o el neutro si no hay baile. Es un archivo aparte y no SVG
 * en línea: una lista larga repite la imagen, no sus trazos. Los dibuja
 * scripts/generate-logos.mjs. Decorativo: el nombre siempre va al lado.
 */
export function DanceLogo({ danceId, className = 'size-10' }: { danceId: DanceId | null; className?: string }) {
  return <img src={`/logos/${danceId ?? 'song'}.svg`} alt="" draggable={false} className={`artwork ${className}`} />;
}
