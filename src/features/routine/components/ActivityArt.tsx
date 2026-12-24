import type { RoutinePosition } from '@/domain/routineRun';
import { Artwork } from '@/features/artwork';
import { DanceLogo } from '@/ui/DanceLogo';

interface ActivityArtProps {
  position: RoutinePosition | null;
  size?: 'thumb' | 'image';
  className: string;
}

/** La tapa de lo que suena. En un descanso, el baile que viene. */
export function ActivityArt({ position, size, className }: ActivityArtProps) {
  if (!position) return <DanceLogo danceId={null} className={className} />;
  const { resting, nextSong, song } = position;
  if (resting && nextSong) return <DanceLogo danceId={nextSong.danceId} className={className} />;
  return <Artwork track={{ id: song.trackId, danceId: song.danceId }} size={size} className={className} />;
}
