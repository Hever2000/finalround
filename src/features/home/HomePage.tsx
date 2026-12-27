import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { DISCIPLINES, dancesOf } from '@/domain/dances';
import { sortByTitle } from '@/domain/library';
import type { Track } from '@/domain/track';
import { TrackList, openImport, useHomeLayout, useLibrary } from '@/features/library';
import { Button } from '@/ui/Button';
import { EditIcon, ImportIcon } from '@/ui/icons';
import { EmptyState, PageHeader, SectionTitle } from '@/ui/Page';
import { useEntrance } from '@/ui/useEntrance';
import { HomeEditor } from './components/HomeEditor';
import { HomeTiles } from './components/HomeTiles';
import { DanceTile } from './components/Tile';

const LIST_SIZE = 5;

const focus = (button: HTMLButtonElement | null) => button?.focus();

export function HomePage() {
  const { t } = useTranslation();
  const library = useLibrary();
  const home = useHomeLayout();
  const [editing, setEditing] = useState<'never' | 'now' | 'done'>('never');
  if (!library || !home) return null;
  const { tracks } = library;
  const favorites = sortByTitle(tracks.filter((track) => track.favorite)).slice(0, LIST_SIZE);
  const recent = tracks.toSorted((a, b) => b.createdAt - a.createdAt).slice(0, LIST_SIZE);

  if (editing === 'now') {
    return (
      <>
        <PageHeader title={t('home.title')} />
        <HomeEditor home={home} library={library} onClose={() => setEditing('done')} />
      </>
    );
  }
  return (
    <>
      <PageHeader title={t('home.title')} />
      {home.customized ? <HomeTiles layout={home.layout} library={library} /> : <DanceFloor tracks={tracks} />}
      <div className="mt-1 flex justify-end">
        {/* Al cerrar la edición, el foco vuelve a donde estaba. */}
        <button type="button" ref={editing === 'done' ? focus : undefined} onClick={() => setEditing('now')} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-text">
          <EditIcon className="size-4" />
          {t('home.edit')}
        </button>
      </div>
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
        <div className="mt-4 grid grid-cols-1 gap-x-12 gap-y-8 xl:grid-cols-2">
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

/** Inicio como viene: las dos disciplinas, una al lado de la otra. */
function DanceFloor({ tracks }: { tracks: readonly Track[] }) {
  const { t } = useTranslation();
  const entrance = useEntrance();
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-1 lg:grid-cols-2 lg:gap-4">
      {DISCIPLINES.map((discipline) => (
        <section key={discipline} aria-label={t(`disciplines.${discipline}`)}>
          <ul className={`${entrance} grid h-full gap-1.5 sm:grid-cols-5`}>
            {dancesOf(discipline).map(({ id }) => (
              <li key={id}>
                <DanceTile danceId={id} tracks={tracks} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
