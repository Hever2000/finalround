import { useTranslation } from 'react-i18next';
import { interpretFor, toDanceBpm } from '@/domain/tempo';
import type { TempoEstimate } from '@/domain/tempoEstimate';
import { useBpmStore } from '../bpmStore';

/** Qué tan firme es el resultado, y de dónde sale esa afirmación. */
export function ConfidenceNote({ estimate, live = false }: { estimate: TempoEstimate; live?: boolean }) {
  const { t } = useTranslation();
  const danceId = useBpmStore((state) => state.danceId);
  const factor = danceId ? interpretFor(estimate.bpm, danceId) / estimate.bpm : 1;
  const low = toDanceBpm(estimate.low * factor, danceId);
  const high = toDanceBpm(estimate.high * factor, danceId);
  return (
    <div className="text-sm">
      <p>
        <span className="font-semibold">{t(`bpm.confidence.${estimate.confidence}`)}</span>{' '}
        <span className="text-muted">
          {t(live ? 'bpm.confidence.liveAgreement' : 'bpm.confidence.agreement', { agreeing: estimate.agreeing, total: estimate.total })}
        </span>
      </p>
      {estimate.varies && low !== high && <p className="mt-1">{t('bpm.confidence.varies', { low, high })}</p>}
      <details className="mt-1">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted underline underline-offset-4">{t('bpm.confidence.what')}</summary>
        <p className="max-w-prose text-muted">{t('bpm.confidence.explanation')}</p>
      </details>
    </div>
  );
}
