import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createCollection, createCollectionInNewFolder } from '@/core/db';
import type { Folder } from '@/domain/folder';
import { SelectField, TextField } from '@/ui/Field';
import { NameSheet } from '@/ui/NameSheet';
import { useFolderName } from '../useFolderName';

interface NewPlaylistSheetProps {
  folders: readonly Folder[];
  trackIds: readonly string[];
  onCreated: (name: string) => void;
  onClose: () => void;
}

/** Cuando no se la crea desde una carpeta: también hay que decir en cuál va, o crearla. */
export function NewPlaylistSheet({ folders, trackIds, onCreated, onClose }: NewPlaylistSheetProps) {
  const { t } = useTranslation();
  const nameOf = useFolderName();
  // Vacío: en una carpeta nueva.
  const [folderId, setFolderId] = useState(folders[0]?.id ?? '');
  const [folderName, setFolderName] = useState('');
  return (
    <NameSheet
      title={t('library.newPlaylist')}
      submitLabel={t('collection.create')}
      incomplete={!folderId && !folderName.trim()}
      onSubmit={async (name) => {
        await (folderId ? createCollection(folderId, name, trackIds) : createCollectionInNewFolder(folderName, name, trackIds));
        onCreated(name);
      }}
      onClose={onClose}
    >
      {folders.length > 0 && (
        <SelectField label={t('playlist.folder')} value={folderId} onChange={(event) => setFolderId(event.target.value)}>
          {folders.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {nameOf(folder)}
            </option>
          ))}
          <option value="">{t('library.newFolder')}</option>
        </SelectField>
      )}
      {!folderId && (
        <TextField label={t('folders.name')} value={folderName} maxLength={80} onChange={(event) => setFolderName(event.target.value)} />
      )}
    </NameSheet>
  );
}
