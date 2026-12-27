import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addToCollection } from '@/core/db';
import type { Collection } from '@/domain/collection';
import { playlistsOf } from '@/domain/folder';
import { PlaylistArtwork } from '@/features/artwork';
import { CheckIcon, PlusIcon } from '@/ui/icons';
import { Sheet, SheetAction } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { useFolderName } from '../useFolderName';
import { useLibrary } from '../useLibrary';
import { NewPlaylistSheet } from './NewPlaylistSheet';

interface AddToCollectionSheetProps {
  trackIds: readonly string[];
  onClose: (added: boolean) => void;
}

export function AddToCollectionSheet({ trackIds, onClose }: AddToCollectionSheetProps) {
  const { t } = useTranslation();
  const nameOf = useFolderName();
  const { folders, collections } = useLibrary() ?? { folders: [], collections: [] };
  const count = trackIds.length;
  const [creating, setCreating] = useState(false);

  if (creating) {
    return (
      <NewPlaylistSheet
        folders={folders}
        trackIds={trackIds}
        onCreated={(name) => {
          showToast(t('track.addedTo', { name, count }));
          onClose(true);
        }}
        onClose={() => onClose(false)}
      />
    );
  }

  const add = async (collection: Collection) => {
    try {
      await addToCollection(collection.id, trackIds);
      showToast(t('track.addedTo', { name: collection.name, count }));
      onClose(true);
    } catch {
      showToast(t('track.saveFailed'));
      onClose(false);
    }
  };

  return (
    <Sheet title={t('track.addToCollection')} onClose={() => onClose(false)}>
      {folders.map((folder) => {
        const playlists = playlistsOf(collections, folder.id);
        if (playlists.length === 0) return null;
        return (
          <section key={folder.id} aria-label={nameOf(folder)} className="mb-4">
            <h3 className="mb-1 truncate font-display text-lg font-bold text-folder">{nameOf(folder)}</h3>
            {playlists.map((playlist) => (
              <SheetAction key={playlist.id} icon={<PlaylistArtwork playlistId={playlist.id} className="size-9" />} onClick={() => void add(playlist)}>
                <span className="min-w-0 flex-1 truncate">{playlist.name}</span>
                {trackIds.every((id) => playlist.trackIds.includes(id)) && <CheckIcon className="size-5 shrink-0 text-muted" />}
              </SheetAction>
            ))}
          </section>
        );
      })}
      <SheetAction icon={<PlusIcon />} onClick={() => setCreating(true)}>
        {t('library.newPlaylist')}
      </SheetAction>
    </Sheet>
  );
}
