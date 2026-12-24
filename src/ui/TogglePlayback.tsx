import { useTranslation } from 'react-i18next';
import { IconButton } from './Button';
import { PauseIcon, PlayIcon } from './icons';

interface TogglePlaybackProps {
  playing: boolean;
  onToggle: () => void;
  large?: boolean;
}

export function TogglePlayback({ playing, onToggle, large = false }: TogglePlaybackProps) {
  const { t } = useTranslation();
  const Icon = playing ? PauseIcon : PlayIcon;
  return (
    <IconButton
      label={t(playing ? 'simulator.pause' : 'simulator.resume')}
      onClick={onToggle}
      className={`bg-action text-on-action hover:bg-action hover:opacity-90 ${large ? 'size-18' : ''}`}
    >
      <Icon className={large ? 'size-9' : ''} />
    </IconButton>
  );
}
