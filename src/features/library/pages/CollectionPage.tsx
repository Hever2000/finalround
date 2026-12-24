import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { addToCollection, deleteCollection, renameCollection, reorderCollection } from '@/core/db';
import type { Collection } from '@/domain/collection';
import { tracksOfCollection } from '@/domain/library';
import { IconButton } from '@/ui/Button';
import { EditIcon, ImportIcon, MoreIcon, PlusIcon, TrashIcon } from '@/ui/icons';
import { NameSheet } from '@/ui/NameSheet';
import { EmptyState, PageHeader } from '@/ui/Page';
import { ConfirmSheet, Sheet, SheetAction } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { PlayButtons } from '../components/PlayButtons';
import { SelectableTrackList } from '../components/SelectableTrackList';
import { openImport } from '../importStore';
import { AddTracksSheet } from '../sheets/AddTracksSheet';
import { useLibrary } from '../useLibrary';

export function CollectionPage() {
  const { t } = useTranslation();
  const { collectionId } = useParams();
  const [adding, setAdding] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const library = useLibrary();
  if (!library) return null;
  const collection = library.collections.find(({ id }) => id === collectionId);
  if (!collection) return <PageHeader title={t('library.notFound')} backTo="/library" />;

  const tracks = tracksOfCollection(library.tracks, collection);
  const move = (from: number, to: number) => {
    reorderCollection(collection.id, from, to).catch(() => showToast(t('track.saveFailed')));
  };

  return (
    <>
      <PageHeader
        title={collection.name}
        backTo="/library"
        meta={t('common.songs', { count: tracks.length })}
        actions={
          <>
            <PlayButtons tracks={tracks} />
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
      {showOptions && <CollectionOptions collection={collection} onClose={() => setShowOptions(false)} />}
    </>
  );
}

function CollectionOptions({ collection, onClose }: { collection: Collection; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [view, setView] = useState<'menu' | 'rename' | 'delete'>('menu');

  if (view === 'rename') {
    return (
      <NameSheet
        title={t('collection.rename')}
        submitLabel={t('common.save')}
        initialName={collection.name}
        onSubmit={(name) => renameCollection(collection.id, name)}
        onClose={onClose}
      />
    );
  }
  if (view === 'delete') {
    const remove = async () => {
      try {
        await deleteCollection(collection.id);
        await navigate('/library', { replace: true });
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
      <SheetAction
        icon={<ImportIcon />}
        onClick={() => {
          onClose();
          openImport({ collectionId: collection.id });
        }}
      >
        {t('library.importSongs')}
      </SheetAction>
      <SheetAction icon={<EditIcon />} onClick={() => setView('rename')}>
        {t('collection.rename')}
      </SheetAction>
      <SheetAction danger icon={<TrashIcon />} onClick={() => setView('delete')}>
        {t(collection.kind === 'folder' ? 'collection.deleteFolder' : 'collection.deletePlaylist')}
      </SheetAction>
    </Sheet>
  );
}
