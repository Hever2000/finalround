import { useTranslation } from 'react-i18next';
import { DISCIPLINES, dancesOf } from '@/domain/dances';
import { countByDance } from '@/domain/library';
import { isPlayable, toggleDance } from '@/domain/routine';
import { openImport } from '@/features/library';
import { Button } from '@/ui/Button';
import { DanceLogo } from '@/ui/DanceLogo';
import { ImportIcon, MusicIcon } from '@/ui/icons';
import { SectionTitle } from '@/ui/Page';
import { updateRoutine } from '../draftStore';
import type { EditedRoutine } from '../useEditedRoutine';

/** Los diez ritmos, para elegir los que se quieran, con las canciones que hay de cada uno. */
export function DanceGrid({ routine: { plan, tracks, problems } }: { routine: EditedRoutine }) {
  const { t } = useTranslation();
  const counts = countByDance(tracks.filter(isPlayable));
  const chosen = new Set(plan.blocks.map(({ id }) => id));
  const silent = problems.flatMap((problem) => (problem.kind === 'noSongs' ? [problem.danceId] : []));
  return (
    <section>
      <SectionTitle>{t('routine.dances')}</SectionTitle>
      {DISCIPLINES.map((discipline) => (
        <div key={discipline} role="group" aria-label={t(`disciplines.${discipline}`)} className="mb-3">
          <p aria-hidden="true" className="mb-1 text-sm text-muted">
            {t(`disciplines.${discipline}`)}
          </p>
          <ul className="grid grid-cols-5 gap-1">
            {dancesOf(discipline).map(({ id }) => {
              const selected = chosen.has(id);
              const count = counts[id] ?? 0;
              const name = t(`dances.${id}`);
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${name}: ${count > 0 ? t('common.songs', { count }) : t('simulator.noSongs')}`}
                    onClick={() => updateRoutine((current) => toggleDance(current, id, tracks))}
                    className={`flex h-full w-full flex-col items-center gap-1.5 rounded-md px-0.5 pt-2 pb-1.5 text-center ${selected ? 'bg-action text-on-action' : 'bg-surface hover:bg-raised'}`}
                  >
                    <DanceLogo danceId={id} className="size-11 sm:size-12" />
                    <span className="grid flex-1 place-items-center font-display text-sm leading-[1.05] font-semibold">{name}</span>
                    <span className={`tabular flex items-center gap-0.5 text-xs ${selected ? '' : count > 0 ? 'text-muted' : 'text-danger'}`}>
                      <MusicIcon className="size-3.5" />
                      {count}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {silent.map((danceId) => {
        const dance = t(`dances.${danceId}`);
        return (
          <div key={danceId} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-raised p-3 text-sm">
            <p className="min-w-0 flex-1 basis-48">{t('routine.problems.noSongs', { dance })}</p>
            <Button
              variant="secondary"
              icon={<ImportIcon />}
              aria-label={t('simulator.importDance', { dance })}
              onClick={() => openImport({ danceId })}
            >
              {t('library.import')}
            </Button>
          </div>
        );
      })}
    </section>
  );
}
