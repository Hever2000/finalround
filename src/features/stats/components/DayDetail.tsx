import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dateOf, type DayKey } from '@/domain/calendar';
import type { Practice } from '@/domain/stats';
import type { Library } from '@/features/library';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/Sheet';
import { useDuration } from '../useDuration';
import { DanceBars } from './DanceBars';
import { Figure } from './Figure';
import { GroupSplit } from './GroupSplit';

interface DayDetailProps {
  day: DayKey;
  practice: Practice | undefined;
  library: Library;
  /** `null`: ahora no se puede borrar. */
  onDelete: (() => void) | null;
}

export function DayDetail({ day, practice, library, onDelete }: DayDetailProps) {
  const { t, i18n } = useTranslation();
  const duration = useDuration();
  const [confirming, setConfirming] = useState(false);
  const date = new Intl.DateTimeFormat(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' }).format(dateOf(day));
  return (
    <section data-testid="day-detail" className="rounded-xl bg-surface p-4">
      <h2 className="font-display text-xl font-bold first-letter:uppercase">{date}</h2>
      {!practice && <p className="mt-1 text-muted">{t('stats.noPractice')}</p>}
      {practice && (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
            <div className="col-span-2">
              <Figure label={t('stats.totalTime')} value={duration(practice.totalSec)} />
            </div>
            <Figure label={t('stats.finals')} value={String(practice.finals)} />
            <Figure label={t('stats.completed')} value={String(practice.completed)} />
          </dl>
          {practice.groups.length > 0 ? (
            <>
              <h3 className="mt-5 mb-3 text-sm font-medium text-muted">{t('stats.split')}</h3>
              <GroupSplit practice={practice} library={library} />
            </>
          ) : (
            <p className="mt-5 text-sm text-muted">{t('stats.noDanceTime')}</p>
          )}
          {practice.dances.length > 0 && (
            <>
              <h3 className="mt-5 mb-2 text-sm font-medium text-muted">{t('stats.byDance')}</h3>
              <DanceBars label={t('stats.byDance')} dances={practice.dances} />
            </>
          )}
          {onDelete && (
            <Button variant="plain" className="mt-3 -mb-2 -ml-4 text-sm text-muted" onClick={() => setConfirming(true)}>
              {t('stats.deleteDay')}
            </Button>
          )}
        </>
      )}
      {confirming && onDelete && (
        <ConfirmSheet
          title={t('stats.deleteDayTitle')}
          body={t('stats.deleteDayBody', { date })}
          confirmLabel={t('common.delete')}
          onConfirm={() => {
            setConfirming(false);
            onDelete();
          }}
          onClose={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
