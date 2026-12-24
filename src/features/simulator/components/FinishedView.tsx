import { useTranslation } from 'react-i18next';
import { Button } from '@/ui/Button';
import { PageHeader } from '@/ui/Page';
import { simulation, useRoutineInTheWay } from '../simulation';

export function FinishedView() {
  const { t } = useTranslation();
  const busy = useRoutineInTheWay();
  return (
    <>
      <PageHeader title={t('simulator.finished')} backTo="/training" />
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => simulation.repeat()}>{t('simulator.repeat')}</Button>
        <Button variant="secondary" onClick={() => simulation.dismiss()}>
          {t('simulator.backToSetup')}
        </Button>
      </div>
      {busy && <p className="mt-3 text-sm text-muted">{t('simulator.routineRunning')}</p>}
    </>
  );
}
