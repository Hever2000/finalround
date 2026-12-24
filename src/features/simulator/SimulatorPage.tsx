import { FinishedView } from './components/FinishedView';
import { PreparingView } from './components/PreparingView';
import { RunningView } from './components/RunningView';
import { SetupView } from './components/SetupView';
import { useSimulation } from './simulation';

export function SimulatorPage() {
  const phase = useSimulation((state) => state.phase);
  if (phase === 'preparing') return <PreparingView />;
  if (phase === 'ready' || phase === 'running') return <RunningView />;
  if (phase === 'finished') return <FinishedView />;
  return <SetupView />;
}
