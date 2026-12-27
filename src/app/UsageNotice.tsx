import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { closeUsageNotice, usageNoticeShown, usageStore } from '@/core/usage';
import { useRoutineActive } from '@/features/routine';
import { useSimulationActive } from '@/features/simulator';
import { Button } from '@/ui/Button';

/** Se muestra una sola vez, y no interrumpe un entrenamiento ni una simulación. */
export function UsageNotice() {
  const pending = useStore(usageStore, (state) => state.noticePending);
  const simulating = useSimulationActive();
  const training = useRoutineActive();
  return pending && !simulating && !training ? <Notice /> : null;
}

/** Aparte, para que se dé por mostrado recién cuando está en pantalla. */
function Notice() {
  const { t } = useTranslation();
  useEffect(usageNoticeShown, []);
  return (
    <div role="status" className="flex items-center justify-between gap-3 border-b border-line bg-raised px-4 py-2 text-sm">
      <p>{t('usage.notice')}</p>
      <Button className="shrink-0" onClick={closeUsageNotice}>
        {t('usage.close')}
      </Button>
    </div>
  );
}
