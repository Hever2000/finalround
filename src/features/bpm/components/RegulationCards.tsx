import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DanceId } from '@/domain/dances';
import { WDC, WDSF, compareWithRange, compareWithReference, type RangeComparison, type RuleSet } from '@/domain/regulations';
import { SectionTitle } from '@/ui/Page';

/** Los dos reglamentos, siempre juntos. `bpm` es el mismo entero que se ve en grande. */
export function RegulationCards({ bpm, danceId }: { bpm: number; danceId: DanceId | null }) {
  const { t } = useTranslation();
  return (
    <section>
      <SectionTitle>{t('bpm.rules.title')}</SectionTitle>
      {danceId ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <WdsfCard bpm={bpm} danceId={danceId} />
          <WdcCard bpm={bpm} danceId={danceId} />
        </div>
      ) : (
        <p className="text-muted">{t('bpm.rules.needsDance')}</p>
      )}
    </section>
  );
}

function WdsfCard({ bpm, danceId }: { bpm: number; danceId: DanceId }) {
  const { t } = useTranslation();
  const range = WDSF.tempos[danceId];
  const comparison = compareWithRange(bpm, range);
  return (
    <Card
      rules={WDSF}
      limit={t('bpm.rules.range', { ...range })}
      verdict={t(`bpm.rules.${comparison.position}`)}
      detail={<Distance {...comparison} />}
      scale={<Scale low={range.min} high={range.max} value={bpm} />}
    />
  );
}

function Distance({ position, nearest, difference }: RangeComparison) {
  const { t } = useTranslation();
  if (position !== 'inside') return t(`bpm.rules.${position}By`, { difference });
  if (nearest === 'both') return t('bpm.rules.fromBoth', { difference });
  if (difference === 0) return t(nearest === 'min' ? 'bpm.rules.atMin' : 'bpm.rules.atMax');
  return t(nearest === 'min' ? 'bpm.rules.fromMin' : 'bpm.rules.fromMax', { difference });
}

function WdcCard({ bpm, danceId }: { bpm: number; danceId: DanceId }) {
  const { t, i18n } = useTranslation();
  const reference = WDC.tempos[danceId];
  const difference = compareWithReference(bpm, reference);
  const signed = new Intl.NumberFormat(i18n.language, { signDisplay: 'exceptZero' }).format(difference);
  return (
    <Card
      rules={WDC}
      limit={t('bpm.rules.reference', { value: reference.value })}
      verdict={difference === 0 ? t('bpm.rules.matches') : t('units.bpm', { value: signed })}
      detail={t(difference === 0 ? 'bpm.rules.sameAsReference' : 'bpm.rules.fromReference')}
      scale={<Scale low={reference.value} high={reference.value} value={bpm} />}
    />
  );
}

interface CardProps {
  rules: RuleSet;
  limit: string;
  verdict: string;
  detail: ReactNode;
  scale: ReactNode;
}

function Card({ rules, limit, verdict, detail, scale }: CardProps) {
  const { t } = useTranslation();
  return (
    <article aria-label={rules.name} className="flex flex-col rounded-md bg-surface p-4">
      <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-semibold">{rules.name}</span>
        <span className="tabular text-muted">{limit}</span>
      </h3>
      <p className="tabular mt-2 font-display text-2xl leading-tight font-bold">{verdict}</p>
      <p className="tabular">{detail}</p>
      {scale}
      {/* Única salida a Internet de la app, y solo si se toca. */}
      <p className="mt-auto pt-2 text-xs text-muted">
        {t(rules.verification === 'verified' ? 'bpm.rules.source' : 'bpm.rules.indirectSource', {
          document: [rules.title, rules.edition, rules.ruleNumber].filter(Boolean).join(', '),
        })}{' '}
        <a
          href={rules.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('bpm.rules.openSource', { name: rules.name })}
          className="-m-2 inline-block p-2 underline underline-offset-4 hover:text-text"
        >
          {t('bpm.rules.open')}
        </a>
      </p>
    </article>
  );
}

/** El rango o la referencia, y dónde cae la medición. El texto de arriba dice lo mismo. */
function Scale({ low, high, value }: { low: number; high: number; value: number }) {
  const span = Math.max((high - low) * 2, high * 0.2);
  const from = (low + high) / 2 - span;
  const position = (amount: number) => Math.max(0, Math.min(100, ((amount - from) / (span * 2)) * 100));
  return (
    <div aria-hidden="true" className="relative my-2 h-8">
      <span className="absolute inset-x-0 top-3.5 h-1 rounded-full bg-line" />
      {high > low ? (
        <span className="absolute top-2 h-4 rounded-[2px] bg-muted" style={{ left: `${position(low)}%`, width: `${position(high) - position(low)}%` }} />
      ) : (
        <span className="absolute top-1.5 h-5 w-0.5 -translate-x-1/2 bg-muted" style={{ left: `${position(low)}%` }} />
      )}
      <span className="absolute top-2.5 size-3 -translate-x-1/2 rounded-full bg-text ring-2 ring-surface" style={{ left: `${position(value)}%` }} />
    </div>
  );
}
