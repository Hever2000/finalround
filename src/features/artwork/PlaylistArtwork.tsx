import { PlaylistCover } from '@/ui/PlaylistCover';
import { usePlaylistCover } from './playlistCovers';

export function PlaylistArtwork({ playlistId, className }: { playlistId: string; className?: string }) {
  return <PlaylistCover url={usePlaylistCover(playlistId)} className={className} />;
}
