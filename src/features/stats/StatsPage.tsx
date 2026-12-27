import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteWorkouts, listWorkouts } from '@/core/db';
import { practice } from '@/core/practice';
import { dayOf, type DayKey } from '@/domain/calendar';
import { overallStats, practiceByDay } from '@/domain/stats';
import { useLibrary } from '@/features/library';
import { useRoutineActive } from '@/features/routine';
import { CalendarIcon } from '@/ui/icons';
import { EmptyState, PageHeader } from '@/ui/Page';
import { showToast } from '@/ui/toast';
import { Calendar } from './components/Calendar';
import { DayDetail } from './components/DayDetail';
import { Overall } from './components/Overall';

/** El historial día por día y, debajo, todo junto. Se actualiza solo mientras suena música. */
export function StatsPage() {
  const { t } = useTranslation();
  const history = useLiveQuery(async () => ({ workouts: await listWorkouts(), today: dayOf(Date.now()) }), []);
  const library = useLibrary();
  const training = useRoutineActive();
  const [chosen, setChosen] = useState<DayKey | null>(null);
  const days = useMemo(() => practiceByDay(history?.workouts ?? []), [history]);
  const stats = useMemo(() => overallStats(history?.workouts ?? []), [history]);
  if (!history || !library) return null;
  const { workouts, today } = history;
  const selected = chosen ?? today;

  const deleteDay = (day: DayKey) => {
    const ids = workouts.flatMap((workout) => (workout.day === day ? [workout.id] : []));
    practice.forget(new Set(ids));
    deleteWorkouts(ids).catch(() => showToast(t('track.saveFailed')));
  };
  return (
    <>
      <PageHeader title={t('stats.title')} backTo="/training" />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-8 lg:grid-cols-2">
        <div className="space-y-4">
          <Calendar days={days} today={today} selected={selected} onSelect={setChosen} />
          {/* El entrenamiento en curso se sigue escribiendo: borrarlo por la mitad dejaría un resumen falso. */}
          <DayDetail day={selected} practice={days.get(selected)} library={library} onDelete={training && selected === today ? null : () => deleteDay(selected)} />
        </div>
        {workouts.length > 0 ? (
          <Overall stats={stats} library={library} />
        ) : (
          <EmptyState title={t('stats.empty')} body={t('stats.emptyBody')} art={<CalendarIcon className="size-10" />} />
        )}
      </div>
    </>
  );
}
