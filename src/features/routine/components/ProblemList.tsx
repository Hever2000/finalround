import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import type { RoutineProblem } from '@/domain/routine';
import { AlertIcon } from '@/ui/icons';
import type { EditedRoutine } from '../useEditedRoutine';
import { useBlockName } from '../useBlockName';

interface ProblemListProps {
  routine: EditedRoutine;
  /** Las que se muestran acá; por defecto, todas. */
  only?: readonly RoutineProblem['kind'][];
}

/** Por qué todavía no se puede seguir, y qué hacer. */
export function ProblemList({ routine: { plan, library, balance, problems }, only }: ProblemListProps) {
  const { t } = useTranslation();
  const nameOf = useBlockName(plan.blocks);
  const shown = only ? problems.filter(({ kind }) => only.includes(kind)) : problems;
  if (shown.length === 0) return null;

  const describe = (problem: RoutineProblem): string => {
    switch (problem.kind) {
      case 'empty':
        return t('routine.problems.empty');
      case 'overTime':
        return t('routine.problems.overTime', {
          over: formatTime(problem.seconds),
          used: formatTime(balance.usedSec),
          total: formatTime(plan.totalSec),
        });
      case 'noSongs':
        return t('routine.problems.noSongs', { dance: t(`dances.${problem.danceId}`) });
      case 'playlistNoSongs': {
        const block = plan.blocks.find(({ id }) => id === problem.blockId);
        if (block?.kind !== 'playlist') return '';
        const playlist = library.collections.find(({ id }) => id === block.origin.playlist.id);
        const name = nameOf(block);
        if (!playlist) return t('routine.problems.playlistGone', { name });
        return t(block.whole ? 'routine.problems.playlistEmpty' : 'routine.problems.playlistNoneChosen', { name });
      }
      case 'warmupNoSongs':
        return t('routine.problems.warmupNoSongs');
      case 'finalIncomplete': {
        const block = plan.blocks.find(({ id }) => id === problem.blockId);
        return t('routine.problems.finalIncomplete', { name: block ? nameOf(block) : '', count: problem.missing });
      }
    }
  };
  return (
    <ul role="alert" className="mt-3 space-y-2 rounded-md bg-raised p-3 text-sm">
      {shown.map((problem) => (
        <li key={'blockId' in problem ? problem.blockId : problem.kind} className="flex gap-2.5">
          <AlertIcon className="size-5 shrink-0 text-danger" />
          <span className="tabular min-w-0">{describe(problem)}</span>
        </li>
      ))}
    </ul>
  );
}
