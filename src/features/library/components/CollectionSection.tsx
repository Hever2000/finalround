import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createCollection } from '@/core/db';
import type { Collection, CollectionKind } from '@/domain/collection';
import { IconButton } from '@/ui/Button';
import { FolderIcon, PlaylistIcon, PlusIcon } from '@/ui/icons';
import { NameSheet } from '@/ui/NameSheet';
import { SectionTitle } from '@/ui/Page';
import { LibraryLink } from './LibraryLink';

interface CollectionSectionProps {
  kind: CollectionKind;
  collections: readonly Collection[];
}

export function CollectionSection({ kind, collections }: CollectionSectionProps) {
  const { t } = useTranslation();
  const [creating, setCreating] = useState(false);
  const isFolder = kind === 'folder';
  const newLabel = t(isFolder ? 'library.newFolder' : 'library.newPlaylist');
  const own = collections.filter((collection) => collection.kind === kind);

  return (
    <section>
      <SectionTitle
        action={
          <IconButton label={newLabel} onClick={() => setCreating(true)}>
            <PlusIcon />
          </IconButton>
        }
      >
        {t(isFolder ? 'library.folders' : 'library.playlists')}
      </SectionTitle>
      {own.length === 0 ? (
        <p className="text-sm text-muted">{t(isFolder ? 'library.noFolders' : 'library.noPlaylists')}</p>
      ) : (
        <ul>
          {own.map((collection) => (
            <LibraryLink
              key={collection.id}
              to={`/library/collection/${collection.id}`}
              icon={isFolder ? <FolderIcon /> : <PlaylistIcon />}
              label={collection.name}
              count={collection.trackIds.length}
            />
          ))}
        </ul>
      )}
      {creating && (
        <NameSheet
          title={newLabel}
          submitLabel={t('collection.create')}
          onSubmit={(name) => createCollection(kind, name)}
          onClose={() => setCreating(false)}
        />
      )}
    </section>
  );
}
