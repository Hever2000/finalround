import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { SessionBar } from '@/ui/SessionBar';
import { TogglePlayback } from '@/ui/TogglePlayback';
import { ActivityArt } from './components/ActivityArt';
import { routine, useRoutine } from './routine';
import { useBlockName } from './useBlockName';
import { useRoutinePosition } from './useRoutinePosition';

export function RoutineBar() {
  const { t } = useTranslation();
  const playing = useRoutine((state) => state.playing);
  const blocks = useRoutine((state) => state.run.blocks);
  const position = useRoutinePosition();
  const nameOf = useBlockName(blocks);
  return (
    <SessionBar
      label={t('routine.running')}
      to="/training/run"
      openLabel={t('routine.open')}
      art={<ActivityArt position={position} className="size-11" />}
      title={position ? nameOf(position.block) : t('routine.preparingTitle')}
      detail={position ? t('simulator.remaining', { time: formatTime(Math.ceil(position.blockRemainingSec)) }) : t('import.keepOpen')}
      action={position && <TogglePlayback playing={playing} onToggle={() => routine.toggle()} />}
    />
  );
}
