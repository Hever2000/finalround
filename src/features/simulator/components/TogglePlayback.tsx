import { useTranslation } from 'react-i18next';
import { IconButton } from '@/ui/Button';
import { PauseIcon, PlayIcon } from '@/ui/icons';
import { simulation, useSimulation } from '../simulation';

export function TogglePlayback({ large = false }: { large?: boolean }) {
  const { t } = useTranslation();
  const playing = useSimulation((state) => state.playing);
  const Icon = playing ? PauseIcon : PlayIcon;
  return (
    <IconButton
      label={t(playing ? 'simulator.pause' : 'simulator.resume')}
      onClick={() => simulation.toggle()}
      className={`bg-action text-on-action hover:bg-action hover:opacity-90 ${large ? 'size-18' : ''}`}
    >
      <Icon className={large ? 'size-9' : ''} />
    </IconButton>
  );
}
