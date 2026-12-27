import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { danceLimits, isTimed, setBlockDuration, type RoutinePlan, type TimedBlock } from '@/domain/routine';
import type { Track } from '@/domain/track';
import { DurationField } from '@/ui/DurationField';
import { SectionTitle } from '@/ui/Page';
import { Range } from '@/ui/Range';
import { updateRoutine } from '../draftStore';
import { useBlockName } from '../useBlockName';
import type { EditedRoutine } from '../useEditedRoutine';
import { BlockArt } from './BlockArt';
import { ShareEqually } from './SpareTime';

const STEP_SEC = 60;

interface DanceTimeProps {
  block: TimedBlock;
  plan: RoutinePlan;
  tracks: readonly Track[];
}

/** El tiempo de un ritmo o de una playlist: deslizando, de a un minuto o escrito. Los demás compensan. */
export function DanceTime({ block, plan, tracks }: DanceTimeProps) {
  const { t } = useTranslation();
  const { id, durationSec } = block;
  const dance = useBlockName(plan.blocks)(block);
  const limits = danceLimits(plan, tracks);
  /**
   * Un arrastre se calcula siempre desde donde empezó: ir hasta el tope y volver
   * deja a los demás como estaban. Si el plan cambió por otro lado, empieza otro.
   */
  const drag = useRef<{ origin: RoutinePlan; last: RoutinePlan } | null>(null);
  const slide = (seconds: number) =>
    updateRoutine((current) => {
      const origin = drag.current?.last === current ? drag.current.origin : current;
      const last = setBlockDuration(origin, id, seconds, tracks);
      drag.current = { origin, last };
      return last;
    });
  return (
    <>
      <DurationField
        label={dance}
        value={durationSec}
        limits={limits}
        step={STEP_SEC}
        unitSec={60}
        onChange={(seconds) => updateRoutine((current) => setBlockDuration(current, id, seconds, tracks))}
      />
      <div className="flex items-center gap-3">
        <BlockArt block={block} className="size-9" />
        {/* Deslizar en vertical sigue moviendo la página. */}
        <Range
          label={t('routine.danceSlider', { dance })}
          value={durationSec}
          min={limits.min}
          max={limits.max}
          step={STEP_SEC}
          valueText={formatTime(durationSec)}
          disabled={limits.max <= limits.min}
          className="range-large touch-pan-y"
          onChange={slide}
          onCommit={() => {
            drag.current = null;
          }}
        />
      </div>
    </>
  );
}

/** Todos los ritmos y playlists elegidos, para ver cómo cede cada uno. */
export function DanceTimes({ routine }: { routine: EditedRoutine }) {
  const { t } = useTranslation();
  const { plan, tracks } = routine;
  const dances = plan.blocks.filter(isTimed);
  const total = formatTime(dances.reduce((sum, { durationSec }) => sum + durationSec, 0));
  if (dances.length === 0) return null;
  return (
    <section data-testid="dance-times">
      <SectionTitle>{t('routine.danceTimes')}</SectionTitle>
      <p className="tabular text-sm text-muted">
        {dances.length > 1 ? t('routine.danceTimesHint', { time: total }) : `${t('routine.oneDance')} ${total}`}
      </p>
      {dances.length > 1 && (
        <ul className="mt-2 divide-y divide-line">
          {dances.map((block) => (
            <li key={block.id} className="py-2">
              <DanceTime block={block} plan={plan} tracks={tracks} />
            </li>
          ))}
        </ul>
      )}
      <ShareEqually routine={routine} />
    </section>
  );
}
