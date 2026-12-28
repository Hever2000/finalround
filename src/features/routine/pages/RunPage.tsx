import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';
import { formatTime } from '@/domain/format';
import { routineProblems, withPlaylistSongs } from '@/domain/routine';
import { useLibrary } from '@/features/library';
import { Button } from '@/ui/Button';
import { AlertIcon } from '@/ui/icons';
import { PageHeader } from '@/ui/Page';
import { RunningView } from '../components/RunningView';
import { WorkoutSummary } from '../components/WorkoutSummary';
import { useRoutineDraft } from '../draftStore';
import { routine, useRoutine } from '../routine';
import { useItemName } from '../useItemName';

const SUMMARY = '/training/routine';

export function RunPage() {
  const phase = useRoutine((state) => state.phase);
  // Al salir, la rutina deja de existir y esta pantalla se va sola a donde corresponda.
  const [exit, setExit] = useState('/training');
  const cancel = () => {
    setExit(SUMMARY);
    routine.cancel();
  };
  const leave = (path: string) => {
    setExit(path);
    routine.dismiss();
  };
  if (phase === 'idle') return <Navigate to={exit} replace />;
  if (phase === 'preparing') return <PreparingView onCancel={cancel} />;
  if (phase === 'finished') return <FinishedView onLeave={() => leave('/training')} />;
  if (phase === 'failed') return <FailedView onLeave={() => leave(SUMMARY)} />;
  return <RunningView onCancel={cancel} />;
}

function PreparingView({ onCancel }: { onCancel: () => void }) {
  const { t } = useTranslation();
  const progress = useRoutine((state) => state.progress);
  return (
    <div className="max-w-md">
      <PageHeader title={t('routine.preparingTitle')} />
      <p role="status">{t('routine.preparing')}</p>
      <progress aria-label={t('routine.preparingTitle')} value={progress} max={1} className="progress mt-4" />
      <p className="mt-3 text-sm text-muted">{t('import.keepOpen')}</p>
      <Button variant="secondary" className="mt-6" onClick={onCancel}>
        {t('common.cancel')}
      </Button>
    </div>
  );
}

function FinishedView({ onLeave }: { onLeave: () => void }) {
  const { t } = useTranslation();
  const { workout, saveFailed, run, unplayed } = useRoutine((state) => state);
  const itemName = useItemName(run);
  if (!workout) return null;
  const titles = [...new Set(unplayed.map(itemName))];
  const kept = workout.totalSec > 0;
  return (
    <div className="max-w-md">
      <PageHeader title={t(workout.completed ? 'routine.completed' : 'routine.ended')} meta={workout.routineName} />
      <p className="text-sm text-muted">{t('routine.trained')}</p>
      <p className="tabular mb-4 font-display text-6xl leading-tight font-bold" data-testid="workout-total">
        {formatTime(workout.totalSec)}
      </p>
      <WorkoutSummary workout={workout} />
      {titles.length > 0 && (
        <div role="alert" className="mt-4 flex items-center gap-3 rounded-md bg-raised p-3 text-sm">
          <AlertIcon className="size-5 shrink-0 text-danger" />
          <p className="min-w-0 break-words">{t('routine.unplayed', { titles: titles.join(', ') })}</p>
        </div>
      )}
      <p role="status" className={`mt-4 text-sm ${saveFailed ? 'text-danger' : 'text-muted'}`}>
        {t(saveFailed ? 'routine.workoutNotSaved' : kept ? 'routine.workoutSaved' : 'routine.workoutTooShort')}
      </p>
      <Button className="mt-6 w-full" onClick={onLeave}>
        {t('import.finish')}
      </Button>
    </div>
  );
}

function FailedView({ onLeave }: { onLeave: () => void }) {
  const { t } = useTranslation();
  const { failure, name } = useRoutine((state) => state);
  const library = useLibrary();
  const draft = useRoutineDraft((state) => state.plan);
  if (!failure) return null;
  const tracks = library?.tracks ?? [];
  const plan = library && withPlaylistSongs(draft, library.folders, library.collections);
  // Si después de la falla se borró una canción, empezar no haría nada: se resuelve en la rutina.
  const blocked = !plan || routineProblems(plan, tracks).length > 0;
  return (
    <div className="max-w-md">
      <PageHeader title={t('routine.failed')} />
      <div role="alert" className="flex items-center gap-3 rounded-md bg-raised p-3 text-sm">
        <AlertIcon className="size-5 shrink-0 text-danger" />
        <p>{t(`routine.failures.${failure.kind}`, { title: 'title' in failure ? failure.title : '' })}</p>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button disabled={blocked} onClick={() => routine.start(plan!, name, tracks)}>
          {t('routine.retry')}
        </Button>
        <Button variant="secondary" onClick={onLeave}>
          {t('routine.backToRoutine')}
        </Button>
      </div>
    </div>
  );
}
