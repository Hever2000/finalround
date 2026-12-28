import { memo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { shallow } from 'zustand/shallow';
import { formatTime } from '@/domain/format';
import type { Track } from '@/domain/track';
import { Artwork } from '@/features/artwork';
import { IconButton } from '@/ui/Button';
import { HeartFilledIcon, MoreIcon } from '@/ui/icons';

interface TrackRowProps {
  track: Track;
  /** Lugar en la lista. */
  index: number;
  isCurrent: boolean;
  handle?: ReactNode;
  onPlay: (index: number) => void;
  onMore: (trackId: string) => void;
}

/** Cada lectura de la base trae objetos nuevos con los mismos datos: una fila igual no se vuelve a dibujar. */
export const sameRow = <T extends { track: Track }>(previous: T, next: T): boolean =>
  shallow(previous.track, next.track) && shallow({ ...previous, track: next.track }, next);

export const TrackRow = memo(function TrackRow({ track, index, isCurrent, handle, onPlay, onMore }: TrackRowProps) {
  const { t } = useTranslation();
  return (
    <div className={`flex items-center rounded-md ${isCurrent ? 'bg-surface' : 'hover:bg-surface'}`}>
      {handle}
      <button
        type="button"
        aria-label={t('library.playTrack', { title: track.title })}
        aria-current={isCurrent || undefined}
        onClick={() => onPlay(index)}
        className="flex min-h-15 min-w-0 flex-1 items-center gap-3 rounded-md px-2 text-left"
      >
        <Artwork track={track} className="size-11" />
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${isCurrent ? 'font-bold' : 'font-medium'}`}>{track.title}</span>
          <span className="block truncate text-sm text-muted">{track.artist || t('library.unknownArtist')}</span>
        </span>
        {track.favorite && <HeartFilledIcon className="size-4 shrink-0 text-muted" />}
        <span className="tabular text-sm text-muted">{formatTime(track.durationSec)}</span>
      </button>
      <IconButton label={t('library.moreActions', { title: track.title })} className="text-muted" onClick={() => onMore(track.id)}>
        <MoreIcon />
      </IconButton>
    </div>
  );
}, sameRow);
