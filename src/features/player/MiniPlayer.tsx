import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getDance } from '@/domain/dances';
import { Artwork } from '@/features/artwork';
import { SeekBar } from './components/SeekBar';
import { NextButton, PlayButton, PreviousButton, RepeatButton, ShuffleButton } from './components/Transport';
import { usePlayer } from './player';
import { useCurrentTrack } from './useQueueTracks';

/** Barra persistente. En pantallas anchas suma los controles completos. */
export function MiniPlayer() {
  const { t } = useTranslation();
  const isEmpty = usePlayer((state) => state.queue.items.length === 0);
  const progress = usePlayer((state) => (state.duration > 0 ? state.currentTime / state.duration : 0));
  const track = useCurrentTrack();
  if (isEmpty) return null;

  const dance = track?.danceId ? getDance(track.danceId) : null;
  return (
    <section
      aria-label={t('player.region')}
      className="relative flex h-(--mini-height) items-center gap-1 border-t border-line bg-surface pr-[calc(env(safe-area-inset-right)+0.5rem)] pl-[calc(env(safe-area-inset-left)+1rem)] lg:grid lg:grid-cols-[1fr_minmax(24rem,2fr)_1fr] lg:px-4"
    >
      <span
        aria-hidden="true"
        className="absolute inset-x-0 -top-px h-0.5 origin-left bg-text lg:hidden"
        style={{ transform: `scaleX(${progress})` }}
      />
      <Link
        to="/player"
        viewTransition
        aria-label={`${t('player.open')}: ${track?.title ?? ''}`}
        className="flex h-full min-w-0 flex-1 items-center gap-3"
      >
        <Artwork track={track} className="player-art size-11" />
        <span className="min-w-0">
          <span className="block truncate text-[0.9375rem] font-semibold">{track?.title ?? t('player.deletedTrack')}</span>
          <span className="block truncate text-sm text-muted">
            {dance ? t(`dances.${dance.id}`) : track?.artist || t('library.noDance')}
          </span>
        </span>
      </Link>
      <div className="flex items-center gap-1 lg:justify-center">
        <span className="hidden lg:contents">
          <ShuffleButton />
          <PreviousButton />
        </span>
        <PlayButton />
        <NextButton />
        <span className="hidden lg:contents">
          <RepeatButton />
        </span>
      </div>
      <div className="hidden lg:block">
        <SeekBar compact />
      </div>
    </section>
  );
}
