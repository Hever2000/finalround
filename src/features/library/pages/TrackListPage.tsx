import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useParams } from 'react-router';
import { organizeByTitle, setDanceOf } from '@/core/db';
import { isDanceId } from '@/domain/dances';
import { organizableByTitle } from '@/domain/detectDance';
import { sortByImport, tracksOfDance, unclassifiedTracks } from '@/domain/library';
import type { Track } from '@/domain/track';
import { Button, IconButton } from '@/ui/Button';
import { FolderIcon, ImportIcon, PlusIcon } from '@/ui/icons';
import { EmptyState, PageHeader } from '@/ui/Page';
import { showToast } from '@/ui/toast';
import { PlayButtons } from '../components/PlayButtons';
import { SelectableTrackList } from '../components/SelectableTrackList';
import { openImport } from '../importStore';
import { AddTracksSheet } from '../sheets/AddTracksSheet';
import { useLibrary } from '../useLibrary';

interface TrackListViewProps {
  title: string;
  tracks: readonly Track[];
  backTo?: string;
  meta?: string;
  empty: { title: string; body: string };
  /** Se suman a los de reproducir. */
  actions?: ReactNode;
  /** Para salir de la lista vacía. */
  emptyActions?: ReactNode;
}

function TrackListView({ title, tracks, backTo = '/library', meta, empty, actions, emptyActions }: TrackListViewProps) {
  const { t } = useTranslation();
  const sorted = sortByImport(tracks);
  const isEmpty = sorted.length === 0;
  const count = t('common.songs', { count: sorted.length });
  return (
    <>
      <PageHeader
        title={title}
        backTo={backTo}
        meta={isEmpty ? undefined : meta ? `${count} · ${meta}` : count}
        actions={
          !isEmpty && (
            <>
              <PlayButtons tracks={sorted} />
              {actions}
            </>
          )
        }
      />
      {isEmpty ? (
        <EmptyState
          title={empty.title}
          body={empty.body}
          action={emptyActions && <div className="flex flex-wrap gap-2">{emptyActions}</div>}
        />
      ) : (
        <SelectableTrackList tracks={sorted} />
      )}
    </>
  );
}

export function DancePage() {
  const { t } = useTranslation();
  const { danceId } = useParams();
  const { state } = useLocation();
  const [adding, setAdding] = useState(false);
  const library = useLibrary();
  if (!isDanceId(danceId)) return <EmptyState title={t('library.notFound')} body="" />;
  if (!library) return null;
  const dance = t(`dances.${danceId}`);
  const importHere = () => openImport({ danceId });
  const add = async (ids: readonly string[]) => {
    await setDanceOf(ids, danceId);
    showToast(t('track.addedTo', { name: dance, count: ids.length }));
  };
  // Menos relleno: las dos opciones entran en una fila de 375 px.
  const addButton = (
    <Button variant="secondary" className="px-3!" icon={<PlusIcon />} onClick={() => setAdding(true)}>
      {t('library.addExisting')}
    </Button>
  );
  return (
    <>
      <TrackListView
        title={dance}
        backTo={state?.backTo === '/' ? '/' : undefined}
        tracks={tracksOfDance(library.tracks, danceId)}
        empty={{ title: t('library.empty.dance', { dance }), body: t('library.empty.danceBody') }}
        actions={
          <>
            {addButton}
            <Button variant="secondary" className="px-3!" icon={<ImportIcon />} onClick={importHere}>
              {t('library.import')}
            </Button>
          </>
        }
        emptyActions={
          <>
            <Button icon={<ImportIcon />} onClick={importHere}>
              {t('library.importSongs')}
            </Button>
            {addButton}
          </>
        }
      />
      {adding && (
        <AddTracksSheet
          title={t('library.addToDance', { dance })}
          hint={t('library.addToDanceHint')}
          tracks={unclassifiedTracks(library.tracks, library.collections)}
          emptyText={t('library.nothingUnclassified')}
          onAdd={add}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

export function AllTracksPage() {
  const { t } = useTranslation();
  const library = useLibrary();
  if (!library) return null;
  return (
    <TrackListView
      title={t('library.all')}
      tracks={library.tracks}
      empty={{ title: t('library.empty.all'), body: t('library.empty.allBody') }}
      actions={
        <IconButton label={t('library.import')} className="bg-raised" onClick={() => openImport()}>
          <ImportIcon />
        </IconButton>
      }
      emptyActions={
        <Button icon={<ImportIcon />} onClick={() => openImport()}>
          {t('library.importSongs')}
        </Button>
      }
    />
  );
}

export function FavoritesPage() {
  const { t } = useTranslation();
  const library = useLibrary();
  if (!library) return null;
  return (
    <TrackListView
      title={t('library.favorites')}
      tracks={library.tracks.filter((track) => track.favorite)}
      empty={{ title: t('library.empty.favorites'), body: t('library.empty.favoritesBody') }}
    />
  );
}

export function UnclassifiedPage() {
  const { t } = useTranslation();
  const library = useLibrary();
  if (!library) return null;
  const organizable = organizableByTitle(library.tracks, library.collections).size;
  const organize = async () => {
    try {
      const { moved, left } = await organizeByTitle();
      const report = [t('library.organized', { count: moved })];
      if (left > 0) report.push(t('library.leftUnclassified', { count: left }));
      showToast(report.join(' '));
    } catch {
      showToast(t('track.saveFailed'));
    }
  };
  return (
    <TrackListView
      title={t('library.unclassified')}
      tracks={unclassifiedTracks(library.tracks, library.collections)}
      meta={organizable > 0 ? t('library.organizable', { count: organizable }) : undefined}
      empty={{ title: t('library.empty.unclassified'), body: t('library.empty.unclassifiedBody') }}
      actions={
        organizable > 0 && (
          <Button variant="secondary" icon={<FolderIcon />} onClick={() => void organize()}>
            {t('library.organize')}
          </Button>
        )
      }
    />
  );
}
