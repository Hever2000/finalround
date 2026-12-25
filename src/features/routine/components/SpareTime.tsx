import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { redistribute } from '@/domain/routine';
import { Button } from '@/ui/Button';
import { updateRoutine } from '../draftStore';
import type { EditedRoutine } from '../useEditedRoutine';

/** El tiempo sin asignar. No impide empezar. */
export function SpareTime({ routine: { plan, balance } }: { routine: EditedRoutine }) {
  const { t } = useTranslation();
  if (balance.spareSec <= 0 || plan.blocks.length === 0) return null;
  return <p className="tabular mt-1 text-sm text-muted">{t('routine.spare', { time: formatTime(balance.spareSec) })}</p>;
}

/** Cómo volver al reparto automático, si hace falta. */
export function ShareEqually({ routine: { plan, tracks, balance } }: { routine: EditedRoutine }) {
  const { t } = useTranslation();
  const hasDances = plan.blocks.some(({ kind }) => kind === 'dance');
  if (!hasDances || (!plan.customTimes && balance.spareSec <= 0)) return null;
  return (
    <>
      {plan.customTimes && <p className="mt-1 text-sm text-muted">{t('routine.customTimes')}</p>}
      <Button variant="plain" className="-ml-4 text-sm" onClick={() => updateRoutine((current) => redistribute(current, tracks))}>
        {t('routine.redistribute')}
      </Button>
    </>
  );
}
