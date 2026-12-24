import { useTranslation } from 'react-i18next';
import { Button } from '@/ui/Button';
import { PageHeader } from '@/ui/Page';
import { simulation } from '../simulation';

export function FinishedView() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t('simulator.finished')} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => simulation.repeat()}>{t('simulator.repeat')}</Button>
        <Button variant="secondary" onClick={() => simulation.dismiss()}>
          {t('simulator.backToSetup')}
        </Button>
      </div>
    </>
  );
}
