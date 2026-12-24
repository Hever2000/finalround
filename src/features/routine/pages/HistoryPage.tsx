import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteWorkout, listWorkouts } from '@/core/db';
import { formatTime } from '@/domain/format';
import type { Workout } from '@/domain/workout';
import { IconButton } from '@/ui/Button';
import { HistoryIcon, TrashIcon } from '@/ui/icons';
import { EmptyState, PageHeader } from '@/ui/Page';
import { ConfirmSheet } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { useEntrance } from '@/ui/useEntrance';
import { useRoutine } from '../routine';
import { WorkoutSummary } from '../components/WorkoutSummary';

export function HistoryPage() {
  const { t, i18n } = useTranslation();
  const entrance = useEntrance();
  const workouts = useLiveQuery(listWorkouts, []);
  const recordingId = useRoutine((state) => state.recordingId);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  if (!workouts) return null;
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long', timeStyle: 'short' });
  const dateOf = ({ startedAt }: Workout) => format.format(startedAt);
  const deleting = workouts.find(({ id }) => id === deletingId);
  return (
    <div className="max-w-2xl">
      <PageHeader title={t('routine.history')} backTo="/training" />
      {workouts.length === 0 && (
        <EmptyState title={t('routine.historyEmpty')} body={t('routine.historyEmptyBody')} art={<HistoryIcon className="size-10" />} />
      )}
      <ul className={`space-y-3 ${entrance}`}>
        {workouts.map((workout) => (
          <li key={workout.id} className="rounded-xl bg-surface p-4">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-xl leading-tight font-bold break-words">{dateOf(workout)}</h2>
                <p className="tabular text-sm break-words text-muted">
                  {[workout.routineName, t('routine.trainedFor', { time: formatTime(workout.totalSec) })].filter(Boolean).join(' · ')}
                </p>
              </div>
              {/* El que se está registrando se vuelve a escribir solo: borrarlo no serviría. */}
              {workout.id === recordingId ? (
                <p className="shrink-0 rounded-full bg-raised px-3 py-1 text-sm">{t('routine.inProgress')}</p>
              ) : (
                <IconButton
                  label={t('routine.deleteWorkout', { date: dateOf(workout) })}
                  className="-mt-1.5 -mr-1.5 text-muted"
                  onClick={() => setDeletingId(workout.id)}
                >
                  <TrashIcon className="size-5" />
                </IconButton>
              )}
            </div>
            <WorkoutSummary workout={workout} />
          </li>
        ))}
      </ul>
      {deleting && (
        <ConfirmSheet
          title={t('routine.deleteWorkoutTitle')}
          body={dateOf(deleting)}
          confirmLabel={t('common.delete')}
          onConfirm={() => {
            setDeletingId(null);
            deleteWorkout(deleting.id).catch(() => showToast(t('track.saveFailed')));
          }}
          onClose={() => setDeletingId(null)}
        />
      )}
    </div>
  );
}
