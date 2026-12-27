import { useTranslation } from 'react-i18next';
import type { Folder } from '@/domain/folder';

/** La que creó la conversión no tiene nombre propio hasta que se le ponga uno. */
export function useFolderName(): (folder: Pick<Folder, 'name'>) => string {
  const { t } = useTranslation();
  return ({ name }) => name || t('folders.migrated');
}
