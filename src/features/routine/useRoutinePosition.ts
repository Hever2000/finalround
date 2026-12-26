import { routinePosition, type RoutinePosition } from '@/domain/routineRun';
import { useRoutine } from './routine';

/** `null` mientras se prepara y cuando no hay ninguna en curso. */
export function useRoutinePosition(): RoutinePosition | null {
  const started = useRoutine(({ phase }) => phase === 'ready' || phase === 'running');
  const run = useRoutine((state) => state.run);
  const itemIndex = useRoutine((state) => state.itemIndex);
  const currentTime = useRoutine((state) => state.currentTime);
  const blockElapsedSec = useRoutine((state) => state.blockElapsedSec);
  return started ? routinePosition(run, itemIndex, currentTime, blockElapsedSec) : null;
}
