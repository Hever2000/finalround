import { useTranslation } from 'react-i18next';
import { getDance } from '@/domain/dances';
import type { DanceTime } from '@/domain/stats';
import { DanceLogo } from '@/ui/DanceLogo';
import { useDuration } from '../useDuration';

/** Una barra por baile, de mayor a menor. El valor siempre va escrito: el color solo repite la disciplina. */
export function DanceBars({ label, dances }: { label: string; dances: readonly DanceTime[] }) {
  const { t } = useTranslation();
  const duration = useDuration();
  const longest = dances[0]?.seconds ?? 0;
  return (
    <ul aria-label={label} className="space-y-3">
      {dances.map(({ danceId, seconds }) => (
        <li key={danceId} className="flex items-center gap-3">
          <DanceLogo danceId={danceId} className="size-9" />
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">{t(`dances.${danceId}`)}</span>
              <span className="tabular shrink-0 text-sm font-semibold">{duration(seconds)}</span>
            </p>
            <div
              aria-hidden="true"
              className={`mt-1 h-2 min-w-1 rounded-r ${getDance(danceId).discipline === 'latin' ? 'bg-latin' : 'bg-standard'}`}
              style={{ width: `${(seconds / longest) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
