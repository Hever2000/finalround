import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { redistribute } from '@/domain/routine';
import { Button } from '@/ui/Button';
import { updateRoutine } from '../draftStore';
import type { EditedRoutine } from '../useEditedRoutine';

/** El tiempo sin asignar, que no impide empezar, y cómo volver al reparto automático. */
export function SpareTime({ routine: { plan, tracks, balance } }: { routine: EditedRoutine }) {
  const { t } = useTranslation();
  const canShare = plan.blocks.some(({ kind }) => kind === 'dance') && (plan.customTimes || balance.spareSec !== 0);
  return (
    <>
      {balance.spareSec > 0 && plan.blocks.length > 0 && (
        <p className="tabular mt-1 text-sm text-muted">{t('routine.spare', { time: formatTime(balance.spareSec) })}</p>
      )}
      {plan.customTimes && <p className="mt-1 text-sm text-muted">{t('routine.customTimes')}</p>}
      {canShare && (
        <Button variant="plain" className="-ml-4 text-sm" onClick={() => updateRoutine((current) => redistribute(current, tracks))}>
          {t('routine.redistribute')}
        </Button>
      )}
    </>
  );
}
