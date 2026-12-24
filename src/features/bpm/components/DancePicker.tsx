import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { DISCIPLINES, dancesOf } from '@/domain/dances';
import { DanceLogo } from '@/ui/DanceLogo';
import { useBpmStore } from '../bpmStore';
import { chooseDance, useFileAnalysis } from '../fileAnalysis';

/** Los diez bailes a la vista, para elegir de un toque. A mano es opcional: tocar el elegido lo quita. */
export function DancePicker() {
  const { t } = useTranslation();
  const titleId = useId();
  const { mode, danceId } = useBpmStore();
  const { phase, source } = useFileAnalysis();
  const optional = mode === 'tap';
  const asking = mode === 'file' && phase === 'waiting' && source !== null;
  return (
    <section aria-labelledby={titleId} className="mb-6 max-w-xl">
      <h2 id={titleId} className={asking ? 'mb-2 font-display text-xl leading-tight font-bold break-words' : 'mb-2 text-sm text-muted'}>
        {asking ? t('bpm.askDance', { title: source.title }) : t(optional ? 'bpm.danceOptional' : 'bpm.dance')}
      </h2>
      <ul className="grid grid-cols-5 gap-1">
        {DISCIPLINES.flatMap(dancesOf).map(({ id }) => {
          const selected = id === danceId;
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => chooseDance(selected && optional ? null : id)}
                className={`flex h-full w-full flex-col items-center gap-1.5 rounded-md px-0.5 pt-2 pb-1.5 text-center ${selected ? 'bg-action text-on-action' : 'hover:bg-surface'}`}
              >
                <DanceLogo danceId={id} className="size-11 sm:size-12" />
                <span className="grid flex-1 place-items-center font-display text-sm leading-[1.05] font-semibold">{t(`dances.${id}`)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
