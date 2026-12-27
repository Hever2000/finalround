import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { resetHomeLayout } from '@/core/db';
import { DISCIPLINES, dancesOf } from '@/domain/dances';
import { playlistsOf } from '@/domain/folder';
import { danceItem, hideItem, moveItem, parseHomeItem, playlistItem, showItem, type HomeItem } from '@/domain/home';
import { PlaylistArtwork } from '@/features/artwork';
import { useEditHome, useFolderName, type HomeChoice, type Library } from '@/features/library';
import { Button, IconButton } from '@/ui/Button';
import { DanceLogo } from '@/ui/DanceLogo';
import { HideIcon, PlusIcon } from '@/ui/icons';
import { SectionTitle } from '@/ui/Page';
import { SortableList } from '@/ui/SortableList';
import { showToast } from '@/ui/toast';

/** Al abrir, el foco va a «Listo»: el botón que se tocó ya no está. */
const focus = (button: HTMLButtonElement | null) => button?.focus();

interface Entry {
  id: HomeItem;
  name: string;
  /** Con la carpeta, si es una playlist: dos pueden llamarse igual. */
  title: string;
  folder?: string;
}

interface Group {
  id: string;
  name: string;
  tone: string;
  entries: Entry[];
}

/** Qué se ve en Inicio y en qué orden. Cada cambio se guarda en el momento. */
export function HomeEditor({ home, library, onClose }: { home: HomeChoice; library: Library; onClose: () => void }) {
  const { t } = useTranslation();
  const edit = useEditHome();
  const groups = useGroups(library);

  const all = new Map(groups.flatMap(({ entries }) => entries).map((entry) => [entry.id, entry]));
  const shown = home.layout.flatMap((item) => all.get(item) ?? []);
  const hidden = groups
    .map((group) => ({ ...group, entries: group.entries.filter(({ id }) => !home.layout.includes(id)) }))
    .filter(({ entries }) => entries.length > 0);

  const toggle = (item: HomeItem, change: typeof showItem) => void edit((layout) => change(layout, item));
  const reset = () => {
    resetHomeLayout().catch(() => showToast(t('track.saveFailed')));
  };

  return (
    <div className="grid gap-x-12 gap-y-7 lg:grid-cols-2">
      <section aria-label={t('home.shown')} className="min-w-0">
        <SectionTitle
          action={
            <Button ref={focus} onClick={onClose}>
              {t('home.done')}
            </Button>
          }
        >
          {t('home.shown')}
        </SectionTitle>
        {shown.length === 0 && <p className="py-2 text-muted">{t('home.nothingShown')}</p>}
        <SortableList entries={shown} onMove={(from, to) => void edit((layout) => moveItem(layout, shown[from]!.id, shown[to]!.id))}>
          {(entry, handle) => (
            <Row entry={entry} leading={handle}>
              <IconButton label={t('home.hide', { name: entry.title })} className="text-muted" onClick={() => toggle(entry.id, hideItem)}>
                <HideIcon />
              </IconButton>
            </Row>
          )}
        </SortableList>
        {home.customized && (
          <button type="button" onClick={reset} className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-text">
            {t('home.reset')}
          </button>
        )}
      </section>
      <section aria-label={t('home.hidden')} className="min-w-0">
        <SectionTitle>{t('home.hidden')}</SectionTitle>
        {hidden.length === 0 && <p className="py-2 text-muted">{t('home.nothingHidden')}</p>}
        <div className="grid gap-5">
          {hidden.map((group) => (
            <div key={group.id} className="min-w-0">
              <h3 className={`truncate py-1 font-semibold ${group.tone}`}>{group.name}</h3>
              <ul aria-label={group.name}>
                {group.entries.map((entry) => (
                  <li key={entry.id}>
                    <Row entry={{ ...entry, folder: undefined }}>
                      <IconButton label={t('home.show', { name: entry.title })} className="bg-raised" onClick={() => toggle(entry.id, showItem)}>
                        <PlusIcon />
                      </IconButton>
                    </Row>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Row({ entry, leading, children }: { entry: Entry; leading?: ReactNode; children: ReactNode }) {
  const parsed = parseHomeItem(entry.id);
  return (
    <div className="flex min-h-14 items-center gap-2">
      {leading}
      {parsed && ('danceId' in parsed ? <DanceLogo danceId={parsed.danceId} className="size-11" /> : <PlaylistArtwork playlistId={parsed.playlistId} className="size-11" />)}
      <span className="min-w-0 flex-1 pl-1">
        <span className="block truncate font-medium">{entry.name}</span>
        {entry.folder && <span className="block truncate text-sm text-folder">{entry.folder}</span>}
      </span>
      {children}
    </div>
  );
}

/** Todo lo que puede ir en Inicio: Latin, Standard y cada carpeta propia. */
function useGroups({ folders, collections }: Library): Group[] {
  const { t } = useTranslation();
  const nameOf = useFolderName();
  return [
    ...DISCIPLINES.map((discipline) => ({
      id: discipline,
      name: t(`disciplines.${discipline}`),
      tone: discipline === 'latin' ? 'text-latin' : 'text-standard',
      entries: dancesOf(discipline).map(({ id }) => ({ id: danceItem(id), name: t(`dances.${id}`), title: t(`dances.${id}`) })),
    })),
    ...folders.map((folder) => ({
      id: folder.id,
      name: nameOf(folder),
      tone: 'text-folder',
      entries: playlistsOf(collections, folder.id).map(({ id, name }) => ({
        id: playlistItem(id),
        name,
        title: `${name}, ${nameOf(folder)}`,
        folder: nameOf(folder),
      })),
    })),
  ];
}
