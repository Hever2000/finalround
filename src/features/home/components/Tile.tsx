import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Collection } from '@/domain/collection';
import type { DanceId } from '@/domain/dances';
import { tracksOfCollection, tracksOfDance } from '@/domain/library';
import type { Track } from '@/domain/track';
import { PlaylistArtwork } from '@/features/artwork';
import { DanceLogo } from '@/ui/DanceLogo';

/** Para que «Volver» regrese acá y no a Mi música. */
const FROM_HOME = { backTo: '/' };

const TILE =
  'flex h-full min-h-14 w-full items-center gap-2.5 rounded-md p-2 text-left transition sm:flex-col sm:items-start sm:justify-between sm:gap-4 sm:p-3';
const ART = 'size-11 sm:h-auto sm:w-full sm:max-w-16';

interface TileProps {
  to: string;
  name: string;
  /** Lo que se anuncia antes de la cantidad, si con el nombre no alcanza. */
  label?: string;
  count: number;
  art: ReactNode;
  className?: string;
  nameClass?: string;
}

/** Sin canciones se ve apagado. */
function Tile({ to, name, label = name, count, art, className = '', nameClass = '' }: TileProps) {
  const { t } = useTranslation();
  return (
    <Link
      to={to}
      viewTransition
      state={FROM_HOME}
      aria-label={`${label}: ${count > 0 ? t('common.songs', { count }) : t('home.danceEmpty')}`}
      className={`${TILE} ${count > 0 ? 'bg-surface hover:bg-raised' : 'text-muted ring-1 ring-line ring-inset hover:bg-surface [&>.artwork]:opacity-45'} ${className}`}
    >
      {art}
      <span className={`min-w-0 font-display text-base leading-tight font-semibold ${nameClass}`}>{name}</span>
    </Link>
  );
}

export function DanceTile({ danceId, tracks }: { danceId: DanceId; tracks: readonly Track[] }) {
  const { t } = useTranslation();
  return (
    <Tile
      to={`/library/dance/${danceId}`}
      name={t(`dances.${danceId}`)}
      count={tracksOfDance(tracks, danceId).length}
      art={<DanceLogo danceId={danceId} className={ART} />}
    />
  );
}

/** El borde con el color de las carpetas la distingue de los bailes. */
export function PlaylistTile({ playlist, folderName, tracks }: { playlist: Collection; folderName: string; tracks: readonly Track[] }) {
  return (
    <Tile
      to={`/library/collection/${playlist.id}`}
      name={playlist.name}
      label={`${playlist.name}, ${folderName}`}
      count={tracksOfCollection(tracks, playlist).length}
      art={<PlaylistArtwork playlistId={playlist.id} className={ART} />}
      className="relative overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-folder"
      nameClass="line-clamp-2 wrap-anywhere"
    />
  );
}
