import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteWorkouts, listWorkouts } from '@/core/db';
import { practice } from '@/core/practice';
import { dayOf, monthOf, type DayKey } from '@/domain/calendar';
import { overallStats, practiceByDay } from '@/domain/stats';
import { useLibrary } from '@/features/library';
import { useRoutineActive } from '@/features/routine';
import { CalendarIcon } from '@/ui/icons';
import { EmptyState, PageHeader } from '@/ui/Page';
import { showToast } from '@/ui/toast';
import { Calendar } from './components/Calendar';
import { DayDetail } from './components/DayDetail';
import { Overall } from './components/Overall';

function onVisibilityChange(listener: () => void): () => void {
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
}

/** La app instalada puede quedar abierta varios días: se revisa al volver a ella y cada vez que se dibuja. */
const useToday = (): DayKey => useSyncExternalStore(onVisibilityChange, () => dayOf(Date.now()));

/** El historial día por día y, debajo, todo junto. Se actualiza solo mientras suena música. */
export function StatsPage() {
  const { t } = useTranslation();
  const workouts = useLiveQuery(listWorkouts, []);
  const today = useToday();
  const library = useLibrary();
  const training = useRoutineActive();
  const [chosen, setChosen] = useState<DayKey | null>(null);
  const days = useMemo(() => practiceByDay(workouts ?? []), [workouts]);
  const stats = useMemo(() => overallStats(workouts ?? []), [workouts]);
  if (!workouts || !library) return null;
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
          {/* Al cambiar el mes se arma de nuevo, para mostrar el de hoy. */}
          <Calendar key={monthOf(today)} days={days} today={today} selected={selected} onSelect={setChosen} />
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
