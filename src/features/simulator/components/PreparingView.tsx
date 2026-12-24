import { useTranslation } from 'react-i18next';
import { Button } from '@/ui/Button';
import { PageHeader } from '@/ui/Page';
import { simulation, useSimulation } from '../simulation';

export function PreparingView() {
  const { t } = useTranslation();
  const { song, done } = useSimulation((state) => state.progress);
  const songs = useSimulation((state) => state.songs);
  const label = t('simulator.preparing', { current: song + 1, total: songs.length });
  return (
    <>
      <PageHeader title={t('simulator.preparingTitle')} backTo="/training" />
      <div className="max-w-md">
        <p role="status" className="font-medium">
          {label}
        </p>
        <p className="truncate text-muted">{songs[song]?.title}</p>
        <progress aria-label={label} value={done} max={1} className="progress mt-4" />
        <p className="mt-3 text-sm text-muted">{t('import.keepOpen')}</p>
        <Button variant="secondary" className="mt-6" onClick={() => simulation.cancel()}>
          {t('common.cancel')}
        </Button>
      </div>
    </>
  );
}
