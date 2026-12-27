import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { formatTime } from '@/domain/format';
import { DEFAULT_WARMUP_SEC, TOTAL_LIMITS, TOTAL_STEP_SEC, blockSeconds, isTimed, setTotal, setWarmup, type RoutineBlock } from '@/domain/routine';
import { Button, IconButton } from '@/ui/Button';
import { MinusIcon, PlusIcon } from '@/ui/icons';
import { PageHeader, SectionTitle } from '@/ui/Page';
import { DanceGrid } from '../components/DanceGrid';
import { DanceTimes } from '../components/DanceTimes';
import { FinalsSection } from '../components/FinalsSection';
import { PlaylistPicker } from '../components/PlaylistPicker';
import { ProblemList } from '../components/ProblemList';
import { SpareTime } from '../components/SpareTime';
import { WarmupFields } from '../components/WarmupFields';
import { updateRoutine } from '../draftStore';
import { useEditedRoutine, type EditedRoutine } from '../useEditedRoutine';

export function SetupPage() {
  const { t } = useTranslation();
  const routine = useEditedRoutine();
  if (!routine) return null;
  return (
    <>
      <PageHeader title={t('routine.setup')} backTo="/training/full" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-8">
          <TotalField routine={routine} />
          <DanceGrid routine={routine} />
          <PlaylistPicker routine={routine} />
          <DanceTimes routine={routine} />
        </div>
        <div className="space-y-8">
          <FinalsSection routine={routine} />
          <WarmupSection routine={routine} />
          <Balance routine={routine} />
        </div>
      </div>
    </>
  );
}

function TotalField({ routine: { plan, tracks } }: { routine: EditedRoutine }) {
  const { t } = useTranslation();
  const label = t('simulator.total');
  const change = (step: number) => updateRoutine((current) => setTotal(current, current.totalSec + step, tracks));
  return (
    <section>
      <SectionTitle>{label}</SectionTitle>
      <div className="flex items-center justify-between rounded-xl bg-surface p-2">
        <IconButton label={t('simulator.less', { label })} disabled={plan.totalSec <= TOTAL_LIMITS.min} onClick={() => change(-TOTAL_STEP_SEC)}>
          <MinusIcon />
        </IconButton>
        <output className="tabular font-display text-4xl leading-none font-bold" data-testid="routine-total">
          {t('routine.minutes', { value: plan.totalSec / 60 })}
        </output>
        <IconButton label={t('simulator.more', { label })} disabled={plan.totalSec >= TOTAL_LIMITS.max} onClick={() => change(TOTAL_STEP_SEC)}>
          <PlusIcon />
        </IconButton>
      </div>
    </section>
  );
}

function WarmupSection({ routine: { plan, tracks } }: { routine: EditedRoutine }) {
  const { t } = useTranslation();
  const warmup = plan.blocks.find((block) => block.kind === 'warmup');
  // Apagarlo por error no obliga a elegir las canciones de nuevo.
  const [last, setLast] = useState(warmup);
  const toggle = () => {
    if (warmup) setLast(warmup);
    const next = warmup ? null : (last ?? { durationSec: DEFAULT_WARMUP_SEC, trackIds: [] });
    updateRoutine((current) => setWarmup(current, next, tracks));
  };
  return (
    <section>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
        <span className="font-display text-xl font-bold">{t('routine.warmup')}</span>
        <input type="checkbox" checked={Boolean(warmup)} onChange={toggle} className="size-6 shrink-0 accent-(--action)" />
      </label>
      {warmup ? <WarmupFields block={warmup} tracks={tracks} /> : <p className="text-sm text-muted">{t('routine.warmupOff')}</p>}
    </section>
  );
}

/** Cómo queda repartido el tiempo, y el paso siguiente. */
function Balance({ routine }: { routine: EditedRoutine }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { plan, tracks, problems } = routine;
  const sum = (blocks: readonly RoutineBlock[]) => blocks.reduce((total, block) => total + blockSeconds(block, tracks), 0);
  const ofKind = (kind: RoutineBlock['kind']) => plan.blocks.filter((block) => block.kind === kind);
  const dances = plan.blocks.filter(isTimed);
  const even = dances.length > 0 && !plan.customTimes;
  const rows = [
    { key: 'warmup', label: t('routine.warmup'), seconds: sum(ofKind('warmup')) },
    { key: 'finals', label: t('routine.finals'), seconds: sum(ofKind('final')) },
    { key: 'dances', label: t(even ? 'routine.perDance' : 'routine.dances'), seconds: even ? dances.at(-1)!.durationSec : sum(dances) },
  ].filter(({ seconds }) => seconds > 0);
  // Lo demás se puede resolver también en el resumen.
  const blocked = problems.some(({ kind }) => kind === 'empty' || kind === 'overTime');
  return (
    <section>
      <SectionTitle>{t('routine.balance')}</SectionTitle>
      <dl data-testid="routine-balance">
        {rows.map(({ key, label, seconds }) => (
          <div key={key} className="flex items-baseline justify-between gap-3 py-1">
            <dt className="text-muted">{label}</dt>
            <dd className="tabular font-semibold">{formatTime(seconds)}</dd>
          </div>
        ))}
      </dl>
      <SpareTime routine={routine} />
      {plan.blocks.length > 0 && <ProblemList routine={routine} only={['empty', 'overTime']} />}
      <Button className="mt-3 w-full" disabled={blocked} onClick={() => void navigate('/training/routine', { viewTransition: true })}>
        {t('routine.generate')}
      </Button>
      {plan.blocks.length === 0 && <p className="mt-2 text-sm text-muted">{t('routine.problems.empty')}</p>}
    </section>
  );
}
