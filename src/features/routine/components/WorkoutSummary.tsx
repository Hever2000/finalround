import { useTranslation } from 'react-i18next';
import { DANCES } from '@/domain/dances';
import { formatTime } from '@/domain/format';
import type { Workout } from '@/domain/workout';
import { useFolderName } from '@/features/library';
import { DanceLogo } from '@/ui/DanceLogo';
import { FolderIcon } from '@/ui/icons';

const ROW = 'flex min-h-11 items-center gap-3';

/**
 * Cuánto se entrenó de cada baile y de cada carpeta, y cuántas finales. El total
 * va aparte. Cada segundo aparece una vez: una Samba de una carpeta propia está en
 * la carpeta, igual que en el reparto de Estadísticas.
 */
export function WorkoutSummary({ workout: { dances, folders, finals } }: { workout: Pick<Workout, 'dances' | 'folders' | 'finals'> }) {
  const { t } = useTranslation();
  const folderName = useFolderName();
  const custom = Object.entries(folders).toSorted(([, a], [, b]) => b.seconds - a.seconds);
  const trained = DANCES.flatMap(({ id }) => {
    const seconds = (dances[id] ?? 0) - custom.reduce((sum, [, folder]) => sum + (folder.dances[id] ?? 0), 0);
    return seconds > 0 ? [{ id, seconds }] : [];
  });
  return (
    <>
      <ul className="grid gap-x-8 sm:grid-cols-2">
        {trained.map(({ id, seconds }) => (
          <li key={id} className={ROW}>
            <DanceLogo danceId={id} className="size-8" />
            <span className="min-w-0 flex-1 truncate">{t(`dances.${id}`)}</span>
            <span className="tabular text-sm font-semibold">{formatTime(seconds)}</span>
          </li>
        ))}
        {custom.filter(([, { seconds }]) => seconds > 0).map(([id, folder]) => (
          <li key={id} className={ROW}>
            <FolderIcon className="size-8 shrink-0 p-1 text-folder" />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{folderName(folder)}</span>
              <span className="block truncate text-sm text-muted">{Object.values(folder.playlists).map(({ name }) => name).join(', ')}</span>
            </span>
            <span className="tabular text-sm font-semibold">{formatTime(folder.seconds)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm text-muted">{t('routine.finalsDone', { count: finals })}</p>
    </>
  );
}
