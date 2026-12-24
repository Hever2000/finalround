import type { RoutineRun, RunItem } from '@/domain/routineRun';
import { useBlockName } from './useBlockName';

/** Una canción se nombra por su título; una final, por su lugar en la rutina. */
export function useItemName({ blocks }: RoutineRun): (item: RunItem) => string {
  const nameOf = useBlockName(blocks);
  return (item) => {
    if (item.kind === 'song') return item.song.title;
    const block = blocks[item.block];
    return block ? nameOf(block) : '';
  };
}
