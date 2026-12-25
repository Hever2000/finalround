import { useTranslation } from 'react-i18next';
import { DANCES } from '@/domain/dances';
import { formatTime } from '@/domain/format';
import type { Workout } from '@/domain/workout';
import { DanceLogo } from '@/ui/DanceLogo';

/** Cuánto se entrenó de cada baile y cuántas finales. El total va aparte. */
export function WorkoutSummary({ workout: { dances, finals } }: { workout: Pick<Workout, 'dances' | 'finals'> }) {
  const { t } = useTranslation();
  const trained = DANCES.flatMap(({ id }) => (dances[id] ? [{ id, seconds: dances[id] }] : []));
  return (
    <>
      <ul className="grid gap-x-8 sm:grid-cols-2">
        {trained.map(({ id, seconds }) => (
          <li key={id} className="flex min-h-11 items-center gap-3">
            <DanceLogo danceId={id} className="size-8" />
            <span className="min-w-0 flex-1 truncate">{t(`dances.${id}`)}</span>
            <span className="tabular text-sm font-semibold">{formatTime(seconds)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm text-muted">{t('routine.finalsDone', { count: finals })}</p>
    </>
  );
}
