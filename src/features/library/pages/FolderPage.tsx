import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { createCollection, deleteFolder, renameFolder, reorderCollections } from '@/core/db';
import { playlistsOf, type Folder } from '@/domain/folder';
import { Button, IconButton } from '@/ui/Button';
import { EditIcon, MoreIcon, PlusIcon, TrashIcon } from '@/ui/icons';
import { NameSheet } from '@/ui/NameSheet';
import { EmptyState, PageHeader } from '@/ui/Page';
import { ConfirmSheet, Sheet, SheetAction } from '@/ui/Sheet';
import { SortableList } from '@/ui/SortableList';
import { showToast } from '@/ui/toast';
import { PlaylistRow } from '../components/PlaylistRow';
import { useFolderName } from '../useFolderName';
import { useLibrary } from '../useLibrary';

export function FolderPage() {
  const { t } = useTranslation();
  const { folderId } = useParams();
  const nameOf = useFolderName();
  const [sheet, setSheet] = useState<'new' | 'options' | null>(null);
  const library = useLibrary();
  if (!library) return null;
  const folder = library.folders.find(({ id }) => id === folderId);
  if (!folder) return <PageHeader title={t('folders.notFound')} backTo="/library" />;

  const playlists = playlistsOf(library.collections, folder.id);
  const move = (from: number, to: number) => {
    reorderCollections(folder.id, from, to).catch(() => showToast(t('track.saveFailed')));
  };
  const newPlaylist = (
    <Button icon={<PlusIcon />} onClick={() => setSheet('new')}>
      {t('library.newPlaylist')}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={nameOf(folder)}
        tone="folder"
        backTo="/library"
        meta={playlists.length > 0 && t('folders.playlists', { count: playlists.length })}
        actions={
          <>
            {playlists.length > 0 && newPlaylist}
            <IconButton label={t('folders.options')} onClick={() => setSheet('options')}>
              <MoreIcon />
            </IconButton>
          </>
        }
      />
      {playlists.length === 0 ? (
        <EmptyState title={t('folders.empty')} body={t('folders.emptyBody')} action={newPlaylist} />
      ) : (
        <SortableList entries={playlists.map((playlist) => ({ id: playlist.id, title: playlist.name, playlist }))} onMove={move}>
          {({ playlist }, handle) => (
            <div className="flex items-center border-b border-line">
              {handle}
              <PlaylistRow playlist={playlist} tracks={library.tracks} />
            </div>
          )}
        </SortableList>
      )}
      {sheet === 'new' && (
        <NameSheet
          title={t('library.newPlaylist')}
          submitLabel={t('collection.create')}
          onSubmit={(name) => createCollection(folder.id, name)}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'options' && <FolderOptions folder={folder} playlists={playlists.length} onClose={() => setSheet(null)} />}
    </>
  );
}

function FolderOptions({ folder, playlists, onClose }: { folder: Folder; playlists: number; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const name = useFolderName()(folder);
  const [view, setView] = useState<'menu' | 'rename' | 'delete'>('menu');

  if (view === 'rename') {
    return (
      <NameSheet
        title={t('collection.rename')}
        submitLabel={t('common.save')}
        initialName={name}
        onSubmit={(value) => renameFolder(folder.id, value)}
        onClose={onClose}
      />
    );
  }
  if (view === 'delete') {
    const remove = async () => {
      try {
        await deleteFolder(folder.id);
        await navigate('/library', { replace: true });
      } catch {
        showToast(t('track.saveFailed'));
        onClose();
      }
    };
    return (
      <ConfirmSheet
        title={t('collection.deleteTitle', { name })}
        body={playlists > 0 ? t('folders.deleteBody', { count: playlists }) : t('folders.deleteEmptyBody')}
        confirmLabel={t('common.delete')}
        onConfirm={() => void remove()}
        onClose={onClose}
      />
    );
  }
  return (
    <Sheet title={name} onClose={onClose}>
      <SheetAction icon={<EditIcon />} onClick={() => setView('rename')}>
        {t('collection.rename')}
      </SheetAction>
      <SheetAction danger icon={<TrashIcon />} onClick={() => setView('delete')}>
        {t('folders.delete')}
      </SheetAction>
    </Sheet>
  );
}
