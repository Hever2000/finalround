import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { MAX_FINALS, blockSeconds, countFinals, missingSongs, setFinals, type FinalBlock } from '@/domain/routine';
import { useSetupStore } from '@/features/simulator';
import { ForwardIcon, NumberIcon } from '@/ui/icons';
import { SectionTitle } from '@/ui/Page';
import { Segmented } from '@/ui/Segmented';
import { updateRoutine } from '../draftStore';
import { useBlockName } from '../useBlockName';
import type { EditedRoutine } from '../useEditedRoutine';
import { FinalSheet } from './FinalSheet';

const COUNTS = Array.from({ length: MAX_FINALS + 1 }, (_, count) => ({ value: String(count), text: String(count) }));

export function FinalsSection({ routine: { plan, tracks } }: { routine: EditedRoutine }) {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<string | null>(null);
  const nameOf = useBlockName(plan.blocks);
  const finals = plan.blocks.filter((block) => block.kind === 'final');
  const open = finals.find(({ id }) => id === openId);

  const change = (count: string) => {
    const { discipline, drafts } = useSetupStore.getState();
    updateRoutine((current) => setFinals(current, Number(count), { setup: drafts[discipline], name: null }, tracks));
  };
  const placeOf = (block: FinalBlock) => {
    const before = plan.blocks[plan.blocks.indexOf(block) - 1];
    return before ? t('routine.after', { name: nameOf(before) }) : t('routine.atStart');
  };
  return (
    <section>
      <SectionTitle>{t('routine.finals')}</SectionTitle>
      <Segmented label={t('routine.finalsCount')} options={COUNTS} value={String(countFinals(plan))} onChange={change} />
      <ul className="mt-2">
        {finals.map((block) => {
          const missing = missingSongs(block.setup, tracks);
          return (
            <li key={block.id}>
              <button
                type="button"
                onClick={() => setOpenId(block.id)}
                className="-mx-2 flex min-h-16 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-surface"
              >
                <NumberIcon className="size-7 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-lg leading-tight font-bold">
                    {nameOf(block)} · {block.name ?? t(`disciplines.${block.setup.discipline}`)}
                  </span>
                  <span className="block text-sm text-muted">{placeOf(block)}</span>
                  {missing > 0 && <span className="block text-sm text-danger">{t('simulator.pending', { count: missing })}</span>}
                </span>
                <span className="tabular text-sm font-semibold">{formatTime(blockSeconds(block, tracks))}</span>
                <ForwardIcon className="size-5 shrink-0 text-muted" />
              </button>
            </li>
          );
        })}
      </ul>
      {open && <FinalSheet block={open} plan={plan} tracks={tracks} onClose={() => setOpenId(null)} />}
    </section>
  );
}
