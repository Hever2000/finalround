import type { RoutineBlock } from '@/domain/routine';
import { PlaylistArtwork } from '@/features/artwork';
import { DanceLogo } from '@/ui/DanceLogo';
import { NumberIcon } from '@/ui/icons';

/** Cada actividad en una lista: la foto del baile, la portada de la playlist o el número de la final. */
export function BlockArt({ block, className }: { block: RoutineBlock; className: string }) {
  if (block.kind === 'playlist') return <PlaylistArtwork playlistId={block.origin.playlist.id} className={className} />;
  if (block.kind !== 'final') return <DanceLogo danceId={block.kind === 'dance' ? block.danceId : null} className={className} />;
  return (
    <span className={`grid shrink-0 place-items-center rounded-[18%] bg-raised ${className}`}>
      <NumberIcon className="size-7" />
    </span>
  );
}
