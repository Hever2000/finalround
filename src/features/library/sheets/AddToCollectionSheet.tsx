import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addToCollection, createCollection } from '@/core/db';
import type { Collection, CollectionKind } from '@/domain/collection';
import { CheckIcon, FolderIcon, PlaylistIcon, PlusIcon } from '@/ui/icons';
import { NameSheet } from '@/ui/NameSheet';
import { Sheet, SheetAction } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { useLibrary } from '../useLibrary';

interface AddToCollectionSheetProps {
  trackIds: readonly string[];
  onClose: (added: boolean) => void;
}

export function AddToCollectionSheet({ trackIds, onClose }: AddToCollectionSheetProps) {
  const { t } = useTranslation();
  const collections = useLibrary()?.collections ?? [];
  const count = trackIds.length;
  const [creating, setCreating] = useState<CollectionKind | null>(null);

  if (creating) {
    return (
      <NameSheet
        title={t(creating === 'folder' ? 'library.newFolder' : 'library.newPlaylist')}
        submitLabel={t('collection.create')}
        onSubmit={async (name) => {
          await createCollection(creating, name, trackIds);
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
      {collections.map((collection) => (
        <SheetAction
          key={collection.id}
          icon={collection.kind === 'folder' ? <FolderIcon /> : <PlaylistIcon />}
          onClick={() => void add(collection)}
        >
          <span className="min-w-0 flex-1 truncate">{collection.name}</span>
          {trackIds.every((id) => collection.trackIds.includes(id)) && <CheckIcon className="size-5 text-muted" />}
        </SheetAction>
      ))}
      <SheetAction icon={<PlusIcon />} onClick={() => setCreating('folder')}>
        {t('library.newFolder')}
      </SheetAction>
      <SheetAction icon={<PlusIcon />} onClick={() => setCreating('playlist')}>
        {t('library.newPlaylist')}
      </SheetAction>
    </Sheet>
  );
}
