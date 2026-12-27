import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { moveCollection, moveCollectionToNewFolder } from '@/core/db';
import type { Collection } from '@/domain/collection';
import type { Folder } from '@/domain/folder';
import { FolderIcon, PlusIcon } from '@/ui/icons';
import { NameSheet } from '@/ui/NameSheet';
import { Sheet, SheetAction } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { useFolderName } from '../useFolderName';

interface MovePlaylistSheetProps {
  playlist: Collection;
  folders: readonly Folder[];
  onClose: () => void;
}

export function MovePlaylistSheet({ playlist, folders, onClose }: MovePlaylistSheetProps) {
  const { t } = useTranslation();
  const nameOf = useFolderName();
  const [creating, setCreating] = useState(false);
  const done = (name: string) => showToast(t('playlist.moved', { name }));

  if (creating) {
    return (
      <NameSheet
        title={t('library.newFolder')}
        submitLabel={t('playlist.moveHere')}
        onSubmit={async (name) => {
          await moveCollectionToNewFolder(playlist.id, name);
          done(name);
        }}
        onClose={onClose}
      />
    );
  }

  const move = async (folder: Folder) => {
    try {
      await moveCollection(playlist.id, folder.id);
      done(nameOf(folder));
    } catch {
      showToast(t('track.saveFailed'));
    }
    onClose();
  };

  return (
    <Sheet title={t('playlist.move')} onClose={onClose}>
      {folders
        .filter(({ id }) => id !== playlist.folderId)
        .map((folder) => (
          <SheetAction key={folder.id} icon={<FolderIcon className="shrink-0 text-folder" />} onClick={() => void move(folder)}>
            <span className="min-w-0 flex-1 truncate">{nameOf(folder)}</span>
          </SheetAction>
        ))}
      <SheetAction icon={<PlusIcon />} onClick={() => setCreating(true)}>
        {t('library.newFolder')}
      </SheetAction>
    </Sheet>
  );
}
