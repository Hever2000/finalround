import { useTranslation } from 'react-i18next';
import { percentages, type GroupTime, type Practice } from '@/domain/stats';
import { useFolderName, type Library } from '@/features/library';
import { DownIcon } from '@/ui/icons';
import { useDuration } from '../useDuration';

interface GroupSplitProps {
  practice: Pick<Practice, 'groups' | 'unassignedSec'>;
  library: Library;
}

const DISCIPLINE_COLOR = { latin: 'bg-latin', standard: 'bg-standard' };
const colorOf = (group: GroupTime) => (group.kind === 'folder' ? 'bg-folder' : DISCIPLINE_COLOR[group.id]);

const ROW = 'flex min-h-11 items-center gap-2';

/**
 * Latin, Standard y cada carpeta propia. Se identifican por id: una carpeta puede
 * llamarse como un baile, o como otra que ya se borró. Las carpetas comparten
 * color, así que el nombre y los valores van siempre escritos.
 */
export function GroupSplit({ practice: { groups, unassignedSec }, library }: GroupSplitProps) {
  const { t } = useTranslation();
  const duration = useDuration();
  const folderName = useFolderName();
  const percent = percentages(groups.map(({ seconds }) => seconds));
  // Si todavía existe, con el nombre de ahora; si no, con el que tenía.
  const nameOf = (group: GroupTime) =>
    group.kind === 'discipline' ? t(`disciplines.${group.id}`) : folderName(library.folders.find(({ id }) => id === group.id) ?? group);
  const playlistName = (id: string, name: string) => library.collections.find((playlist) => playlist.id === id)?.name ?? name;

  return (
    <>
      <div aria-hidden="true" className="flex h-3 gap-0.5">
        {groups.map((group) => (
          <span key={`${group.kind}-${group.id}`} className={`min-w-1 rounded ${colorOf(group)}`} style={{ flex: `${group.seconds} 1 0` }} />
        ))}
      </div>
      <ul aria-label={t('stats.split')} className="mt-2">
        {groups.map((group, index) => {
          const summary = (
            <>
              <span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${colorOf(group)}`} />
              <span className="flex min-w-0 flex-1 items-center gap-1">
                <span className="truncate">{nameOf(group)}</span>
                {group.kind === 'folder' && <DownIcon className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />}
              </span>
              <span className="tabular shrink-0 text-sm text-muted">{duration(group.seconds)}</span>
              <span className="tabular w-14 shrink-0 text-right font-display text-xl leading-tight font-bold">
                {t('stats.percent', { value: percent[index] })}
              </span>
            </>
          );
          return (
            <li key={`${group.kind}-${group.id}`}>
              {group.kind === 'discipline' ? (
                <div className={ROW}>{summary}</div>
              ) : (
                <details className="group">
                  <summary className={`${ROW} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>{summary}</summary>
                  <ul aria-label={nameOf(group)} className="mb-2 ml-1.5 space-y-1.5 border-l-2 border-folder pl-3 text-sm">
                    {group.playlists.map(({ id, name, seconds }) => (
                      <li key={id ?? ''} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">{id === null ? t('stats.otherLists') : playlistName(id, name)}</span>
                        <span className="tabular shrink-0 pr-16 text-muted">{duration(seconds)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {unassignedSec > 0 && <p className="mt-2 text-sm text-muted">{t('stats.unassigned', { time: duration(unassignedSec) })}</p>}
    </>
  );
}
