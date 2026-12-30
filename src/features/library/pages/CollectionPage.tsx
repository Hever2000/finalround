import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { addToCollection, deleteCollection, reorderCollection, setCollectionSort } from '@/core/db';
import type { Collection, CollectionSort } from '@/domain/collection';
import type { Folder } from '@/domain/folder';
import { hideItem, playlistItem, showItem } from '@/domain/home';
import { tracksOfCollection } from '@/domain/library';
import { PlaylistArtwork } from '@/features/artwork';
import { useBackTo } from '@/ui/backTo';
import { IconButton } from '@/ui/Button';
import { EditIcon, FolderIcon, HomeIcon, ImportIcon, MoreIcon, PlusIcon, TrashIcon } from '@/ui/icons';
import { EmptyState, PageHeader } from '@/ui/Page';
import { Segmented } from '@/ui/Segmented';
import { ConfirmSheet, Sheet, SheetAction } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { PlayButtons } from '../components/PlayButtons';
import { SelectableTrackList } from '../components/SelectableTrackList';
import { openImport } from '../importStore';
import { AddTracksSheet } from '../sheets/AddTracksSheet';
import { EditPlaylistSheet } from '../sheets/EditPlaylistSheet';
import { MovePlaylistSheet } from '../sheets/MovePlaylistSheet';
import { useFolderName } from '../useFolderName';
import { useEditHome, useHomeLayout } from '../useHomeLayout';
import { useLibrary } from '../useLibrary';

export function CollectionPage() {
  const { t } = useTranslation();
  const { collectionId } = useParams();
  const [adding, setAdding] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const nameOf = useFolderName();
  const library = useLibrary();
  const cameFrom = useBackTo('');
  if (!library) return null;
  const collection = library.collections.find(({ id }) => id === collectionId);
  const folder = library.folders.find(({ id }) => id === collection?.folderId);
  if (!collection || !folder) return <PageHeader title={t('library.notFound')} backTo="/library" />;

  const tracks = tracksOfCollection(library.tracks, collection);
  const folderPath = `/library/folder/${folder.id}`;
  const move = (from: number, to: number) => {
    reorderCollection(collection.id, from, to).catch(() => showToast(t('track.saveFailed')));
  };

  return (
    <>
      <PageHeader
        title={collection.name}
        backTo={cameFrom || folderPath}
        meta={
          <div className="mt-2 flex items-center gap-3">
            <PlaylistArtwork playlistId={collection.id} className="size-16" />
            <div className="min-w-0">
              <Link to={folderPath} viewTransition className="block truncate py-1 font-semibold text-folder hover:underline">
                {nameOf(folder)}
              </Link>
              <p>{t('common.songs', { count: tracks.length })}</p>
            </div>
          </div>
        }
        actions={
          <>
            <PlayButtons tracks={tracks} playlistId={collection.id} compact />
            <IconButton label={t('collection.addSongs')} className="bg-raised" onClick={() => setAdding(true)}>
              <PlusIcon />
            </IconButton>
            <IconButton label={t('collection.options')} onClick={() => setShowOptions(true)}>
              <MoreIcon />
            </IconButton>
          </>
        }
      />
      {tracks.length === 0 ? (
        <EmptyState title={t('library.empty.collection')} body={t('library.empty.collectionBody')} />
      ) : (
        <SelectableTrackList tracks={tracks} collectionId={collection.id} onMove={move} />
      )}
      {adding && (
        <AddTracksSheet
          title={t('collection.addSongs')}
          tracks={library.tracks.filter((track) => !collection.trackIds.includes(track.id))}
          emptyText={t('collection.nothingToAdd')}
          onAdd={(ids) => addToCollection(collection.id, ids)}
          onClose={() => setAdding(false)}
        />
      )}
      {showOptions && <CollectionOptions collection={collection} folders={library.folders} onClose={() => setShowOptions(false)} />}
    </>
  );
}

interface CollectionOptionsProps {
  collection: Collection;
  folders: readonly Folder[];
  onClose: () => void;
}

function CollectionOptions({ collection, folders, onClose }: CollectionOptionsProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [view, setView] = useState<'menu' | 'edit' | 'move' | 'delete'>('menu');
  const home = useHomeLayout();
  const editHome = useEditHome();
  const onHome = home?.layout.includes(playlistItem(collection.id));
  const toggleHome = async () => {
    onClose();
    const item = playlistItem(collection.id);
    if (await editHome((layout) => (onHome ? hideItem(layout, item) : showItem(layout, item)))) {
      showToast(t(onHome ? 'playlist.hiddenFromHome' : 'playlist.shownOnHome'));
    }
  };

  const sortBy = (sort: CollectionSort) => {
    setCollectionSort(collection.id, sort).catch(() => showToast(t('track.saveFailed')));
  };

  if (view === 'edit') return <EditPlaylistSheet playlist={collection} onClose={onClose} />;
  if (view === 'move') return <MovePlaylistSheet playlist={collection} folders={folders} onClose={onClose} />;
  if (view === 'delete') {
    const remove = async () => {
      try {
        await deleteCollection(collection.id);
        await navigate(`/library/folder/${collection.folderId}`, { replace: true });
      } catch {
        showToast(t('track.saveFailed'));
        onClose();
      }
    };
    return (
      <ConfirmSheet
        title={t('collection.deleteTitle', { name: collection.name })}
        body={t('collection.deleteBody')}
        confirmLabel={t('common.delete')}
        onConfirm={() => void remove()}
        onClose={onClose}
      />
    );
  }
  return (
    <Sheet title={collection.name} onClose={onClose}>
      <p aria-hidden="true" className="mb-2 text-sm text-muted">
        {t('collection.sort')}
      </p>
      <Segmented
        label={t('collection.sort')}
        options={[
          { value: 'date', text: t('collection.sortDate') },
          { value: 'manual', text: t('collection.sortManual') },
        ]}
        value={collection.sort ?? 'date'}
        onChange={sortBy}
        className="mb-3"
      />
      <SheetAction
        icon={<ImportIcon />}
        onClick={() => {
          onClose();
          openImport({ collectionId: collection.id });
        }}
      >
        {t('library.importSongs')}
      </SheetAction>
      <SheetAction icon={<EditIcon />} onClick={() => setView('edit')}>
        {t('playlist.edit')}
      </SheetAction>
      <SheetAction icon={<FolderIcon />} onClick={() => setView('move')}>
        {t('playlist.move')}
      </SheetAction>
      {home && (
        <SheetAction icon={<HomeIcon />} onClick={() => void toggleHome()}>
          {t(onHome ? 'playlist.hideFromHome' : 'playlist.showOnHome')}
        </SheetAction>
      )}
      <SheetAction danger icon={<TrashIcon />} onClick={() => setView('delete')}>
        {t('playlist.delete')}
      </SheetAction>
    </Sheet>
  );
}
