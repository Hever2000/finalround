import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { DISCIPLINES, dancesOf } from '@/domain/dances';
import { sortByTitle, tracksOfDance } from '@/domain/library';
import type { Track } from '@/domain/track';
import { TrackList, openImport, useLibrary } from '@/features/library';
import { Button } from '@/ui/Button';
import { DanceLogo } from '@/ui/DanceLogo';
import { ImportIcon } from '@/ui/icons';
import { EmptyState, PageHeader, SectionTitle } from '@/ui/Page';
import { useEntrance } from '@/ui/useEntrance';

const LIST_SIZE = 5;

export function HomePage() {
  const { t } = useTranslation();
  const library = useLibrary();
  if (!library) return null;
  const { tracks } = library;
  const favorites = sortByTitle(tracks.filter((track) => track.favorite)).slice(0, LIST_SIZE);
  const recent = tracks.toSorted((a, b) => b.createdAt - a.createdAt).slice(0, LIST_SIZE);

  return (
    <>
      <PageHeader title={t('home.title')} />
      <DanceFloor tracks={tracks} />
      {tracks.length === 0 ? (
        <EmptyState
          title={t('home.emptyTitle')}
          body={t('home.emptyBody')}
          action={
            <Button icon={<ImportIcon />} onClick={() => openImport()}>
              {t('library.importSongs')}
            </Button>
          }
        />
      ) : (
        <div className="mt-9 grid grid-cols-1 gap-x-12 gap-y-8 xl:grid-cols-2">
          {favorites.length > 0 && <Shelf title={t('home.favorites')} tracks={favorites} to="/library/favorites" />}
          <Shelf title={t('home.recent')} tracks={recent} to="/library/all" />
        </div>
      )}
    </>
  );
}

function Shelf({ title, tracks, to }: { title: string; tracks: readonly Track[]; to: string }) {
  const { t } = useTranslation();
  return (
    <section>
      <SectionTitle
        action={
          <Link to={to} viewTransition aria-label={`${t('home.seeAll')}: ${title}`} className="inline-flex min-h-11 items-center text-sm text-muted hover:text-text">
            {t('home.seeAll')}
          </Link>
        }
      >
        {title}
      </SectionTitle>
      <TrackList tracks={tracks} />
    </section>
  );
}

/** Para que «Volver» regrese acá y no a Mi música. */
const FROM_HOME = { backTo: '/' };

const TILE =
  'flex h-full min-h-14 w-full items-center gap-2.5 rounded-md p-2 text-left transition sm:flex-col sm:items-start sm:justify-between sm:gap-4 sm:p-3';

/** Cada baile lleva a su lista; los que no tienen canciones se ven apagados. */
function DanceFloor({ tracks }: { tracks: readonly Track[] }) {
  const { t } = useTranslation();
  const entrance = useEntrance();
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-1 lg:grid-cols-2 lg:gap-4">
      {DISCIPLINES.map((discipline) => (
        <section key={discipline} aria-label={t(`disciplines.${discipline}`)}>
          <ul className={`${entrance} grid h-full gap-1.5 sm:grid-cols-5`}>
            {dancesOf(discipline).map((dance) => {
              const name = t(`dances.${dance.id}`);
              const count = tracksOfDance(tracks, dance.id).length;
              return (
                <li key={dance.id}>
                  <Link
                    to={`/library/dance/${dance.id}`}
                    viewTransition
                    state={FROM_HOME}
                    aria-label={`${name}: ${count > 0 ? t('common.songs', { count }) : t('home.danceEmpty')}`}
                    className={`${TILE} ${count > 0 ? 'bg-surface hover:bg-raised' : 'text-muted ring-1 ring-line ring-inset hover:bg-surface [&>img]:opacity-45'}`}
                  >
                    <DanceLogo danceId={dance.id} className="size-11 sm:h-auto sm:w-full sm:max-w-16" />
                    <span className="min-w-0 font-display text-base leading-tight font-semibold">{name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
