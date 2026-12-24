import type { DanceId } from '@/domain/dances';
import { logoUrl } from '@/domain/logos';

/** Imagen de un baile, o la neutra si no hay baile. Decorativa: el nombre siempre va al lado. */
export function DanceLogo({ danceId, className = 'size-10' }: { danceId: DanceId | null; className?: string }) {
  return <img src={logoUrl(danceId)} alt="" draggable={false} className={`artwork ${className}`} />;
}
