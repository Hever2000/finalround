import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { createCollection, createFolder, reorderFolders } from '@/core/db';
import { playlistsOf, type Folder } from '@/domain/folder';
import { Button, IconButton } from '@/ui/Button';
import { ForwardIcon, GripIcon, PlusIcon } from '@/ui/icons';
import { NameSheet } from '@/ui/NameSheet';
import { Sheet } from '@/ui/Sheet';
import { SortableList } from '@/ui/SortableList';
import { showToast } from '@/ui/toast';
import { useEntrance } from '@/ui/useEntrance';
import { useFolderName } from '../useFolderName';
import type { Library } from '../useLibrary';
import { PlaylistRow } from './PlaylistRow';

/** Las carpetas propias, a continuación de Latin y Standard y con la misma forma. */
export function FolderIndex({ library }: { library: Library }) {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState<'new' | 'sort' | null>(null);
  const { folders } = library;
  return (
    <div>
      {folders.length > 0 && (
        <div className="mb-5 grid gap-x-12 gap-y-6 sm:grid-cols-2">
          {folders.map((folder) => (
            <FolderSection key={folder.id} folder={folder} library={library} />
          ))}
        </div>
      )}
      {folders.length === 0 && <p className="mb-3 max-w-md text-sm text-muted">{t('library.noFolders')}</p>}
      <div className="flex flex-wrap gap-1">
        <Button variant="secondary" icon={<PlusIcon />} onClick={() => setSheet('new')}>
          {t('library.newFolder')}
        </Button>
        {folders.length > 1 && (
          <Button variant="plain" icon={<GripIcon />} className="px-2 text-muted" onClick={() => setSheet('sort')}>
            {t('folders.sort')}
          </Button>
        )}
      </div>
      {sheet === 'new' && (
        <NameSheet title={t('library.newFolder')} submitLabel={t('collection.create')} onSubmit={createFolder} onClose={() => setSheet(null)} />
      )}
      {sheet === 'sort' && <SortFoldersSheet folders={folders} onClose={() => setSheet(null)} />}
    </div>
  );
}

function FolderSection({ folder, library: { tracks, collections } }: { folder: Folder; library: Library }) {
  const { t } = useTranslation();
  const entrance = useEntrance();
  const name = useFolderName()(folder);
  const [creating, setCreating] = useState(false);
  const playlists = playlistsOf(collections, folder.id);
  return (
    <section aria-label={name} className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="min-w-0 font-display text-xl font-bold text-folder">
          <Link to={`/library/folder/${folder.id}`} viewTransition className="flex min-h-11 items-center gap-1">
            <span className="truncate">{name}</span>
            <ForwardIcon className="size-4 shrink-0" />
          </Link>
        </h2>
        <IconButton label={t('folders.newPlaylistIn', { name })} className="-mr-2.5 text-muted" onClick={() => setCreating(true)}>
          <PlusIcon />
        </IconButton>
      </div>
      {playlists.length === 0 ? (
        <p className="text-sm text-muted">{t('folders.empty')}</p>
      ) : (
        <ul className={entrance}>
          {playlists.map((playlist) => (
            <li key={playlist.id} className="-mx-2 flex border-b border-line last:border-0">
              <PlaylistRow playlist={playlist} tracks={tracks} backTo="/library" />
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <NameSheet
          title={t('library.newPlaylist')}
          submitLabel={t('collection.create')}
          onSubmit={(value) => createCollection(folder.id, value)}
          onClose={() => setCreating(false)}
        />
      )}
    </section>
  );
}

function SortFoldersSheet({ folders, onClose }: { folders: readonly Folder[]; onClose: () => void }) {
  const { t } = useTranslation();
  const nameOf = useFolderName();
  const move = (from: number, to: number) => {
    reorderFolders(from, to).catch(() => showToast(t('track.saveFailed')));
  };
  return (
    <Sheet title={t('folders.sort')} onClose={onClose}>
      <SortableList entries={folders.map((folder) => ({ id: folder.id, title: nameOf(folder) }))} onMove={move}>
        {({ title }, handle) => (
          <div className="flex min-h-13 items-center gap-1">
            {handle}
            <span className="min-w-0 truncate font-medium">{title}</span>
          </div>
        )}
      </SortableList>
    </Sheet>
  );
}
