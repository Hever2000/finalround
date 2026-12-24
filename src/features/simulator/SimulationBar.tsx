import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { DanceLogo } from '@/ui/DanceLogo';
import { SessionBar } from '@/ui/SessionBar';
import { TogglePlayback } from '@/ui/TogglePlayback';
import { simulation, useSimulation } from './simulation';
import { shownDance, useSimulationPosition } from './useSimulationPosition';

export function SimulationBar() {
  const { t } = useTranslation();
  const playing = useSimulation((state) => state.playing);
  const position = useSimulationPosition();
  const name = position && t(`dances.${position.song.danceId}`);
  return (
    <SessionBar
      label={t('simulator.title')}
      to="/simulator"
      openLabel={t('simulator.open')}
      art={<DanceLogo danceId={position ? shownDance(position) : null} className="size-11" />}
      title={!position ? t('simulator.preparingTitle') : position.resting ? t('simulator.rest') : name!}
      detail={position ? t('simulator.remaining', { time: formatTime(position.remaining) }) : t('import.keepOpen')}
      action={position && <TogglePlayback playing={playing} onToggle={() => simulation.toggle()} />}
    />
  );
}
