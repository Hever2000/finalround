import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { setFavorite } from '@/core/db';
import { getDance } from '@/domain/dances';
import { Artwork } from '@/features/artwork';
import { IconButton, buttonClass } from '@/ui/Button';
import { DownIcon, HeartFilledIcon, HeartIcon, VolumeIcon } from '@/ui/icons';
import { EmptyState, PageHeader } from '@/ui/Page';
import { SpeedControl } from '@/ui/SpeedControl';
import { QueuePanel } from './components/QueuePanel';
import { SeekBar } from './components/SeekBar';
import { VolumeControl } from './components/VolumeControl';
import { NextButton, PlayButton, PreviousButton, RepeatButton, ShuffleButton } from './components/Transport';
import { player, usePlayer } from './player';
import { useDragToClose } from './useDragToClose';
import { useCurrentTrack } from './useQueueTracks';

export function PlayerPage() {
  const { t } = useTranslation();
  const isEmpty = usePlayer((state) => state.queue.items.length === 0);
  if (isEmpty) {
    return (
      <>
        <PageHeader title={t('player.title')} />
        <EmptyState
          title={t('player.emptyTitle')}
          body={t('player.emptyBody')}
          action={
            <Link to="/library" className={buttonClass()}>
              {t('player.goToLibrary')}
            </Link>
          }
        />
      </>
    );
  }
  return (
    <div className="mx-auto grid max-w-lg grid-cols-1 gap-2 short:max-w-none lg:max-w-none lg:grid-cols-2 lg:gap-14">
      <NowPlaying />
      <QueuePanel />
    </div>
  );
}

function PlayerSpeed() {
  const rate = usePlayer((state) => state.rate);
  return <SpeedControl rate={rate} target={player} />;
}

function NowPlaying() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const track = useCurrentTrack();
  const dance = track?.danceId ? getDance(track.danceId) : null;

  // Al volver, el router repite la transición con la que se abrió.
  // Entrando directo a esta ruta no hay a dónde volver.
  const close = () => {
    if (window.history.state?.idx > 0) void navigate(-1);
    else void navigate('/', { viewTransition: true });
  };
  const area = useRef<HTMLElement>(null);
  useDragToClose(area, close);

  return (
    <section
      ref={area}
      aria-label={t('player.region')}
      className="relative flex h-player flex-col short:-mt-4 short:grid short:grid-cols-[auto_minmax(0,2fr)_minmax(0,3fr)] short:gap-x-4 lg:sticky lg:top-10 lg:self-start"
    >
      <IconButton label={t('common.close')} onClick={close} className="absolute -top-2 -left-2 short:static short:-ml-2">
        <DownIcon />
      </IconButton>
      {/* La tapa se queda con el alto que sobra, sin llegar al botón de cerrar. */}
      <div className="@container-size grid min-h-24 flex-1 place-items-center">
        <Artwork
          track={track}
          size="image"
          className="player-art size-[min(100cqw-5.5rem,100cqh,28rem)] short:size-[min(100cqw,100cqh-1rem)]"
        />
      </div>
      <div className="pt-4 short:self-center short:pt-0">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="line-clamp-2 font-display text-2xl leading-tight font-extrabold break-words tall:text-3xl short:text-xl short:leading-tight short:[@media(max-height:23rem)]:line-clamp-1">
              {track?.title ?? t('player.deletedTrack')}
            </h1>
            <p className="mt-0.5 truncate text-muted tall:mt-1 short:text-sm">
              <span className={dance ? `font-medium ${dance.discipline === 'latin' ? 'text-latin' : 'text-standard'}` : ''}>
                {dance ? t(`dances.${dance.id}`) : t('library.noDance')}
              </span>
              {' · '}
              {track?.artist || t('library.unknownArtist')}
            </p>
          </div>
          {track && (
            <IconButton
              label={t(track.favorite ? 'track.unfavorite' : 'track.favorite')}
              onClick={() => void setFavorite(track.id, !track.favorite)}
            >
              {track.favorite ? <HeartFilledIcon /> : <HeartIcon />}
            </IconButton>
          )}
        </div>
        <div className="tall:mt-2">
          <SeekBar />
        </div>
        <div className="flex items-center justify-between tall:mt-1">
          <ShuffleButton />
          <PreviousButton />
          <PlayButton large />
          <NextButton />
          <RepeatButton />
        </div>
        <div className="mt-2 border-t border-line tall:mt-4 tall:pt-1 short:mt-0 short:border-0">
          <PlayerSpeed />
          {player.volumeAdjustable && (
            <div className="hidden items-center gap-1 lg:flex">
              <span className="grid size-11 shrink-0 place-items-center text-muted">
                <VolumeIcon />
              </span>
              <VolumeControl />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
