import { useTranslation } from 'react-i18next';
import { IconButton } from '@/ui/Button';
import { NextIcon, PauseIcon, PlayIcon, PreviousIcon, RepeatIcon, RepeatOneIcon, ShuffleIcon } from '@/ui/icons';
import { player, usePlayer } from '../player';

export function PlayButton({ large = false }: { large?: boolean }) {
  const { t } = useTranslation();
  const active = usePlayer((state) => state.status === 'playing' || state.status === 'loading');
  return (
    <IconButton
      label={t(active ? 'player.pause' : 'player.play')}
      onClick={() => player.toggle()}
      className={`bg-action text-on-action hover:bg-action hover:opacity-90 ${large ? 'size-18 short:size-14' : ''}`}
    >
      {active ? <PauseIcon className={large ? 'size-9' : ''} /> : <PlayIcon className={large ? 'size-9' : ''} />}
    </IconButton>
  );
}

const TOGGLED = 'bg-raised text-text';

export function ShuffleButton() {
  const { t } = useTranslation();
  const shuffle = usePlayer((state) => state.queue.shuffle);
  return (
    <IconButton
      label={t('player.shuffle')}
      aria-pressed={shuffle}
      onClick={() => player.toggleShuffle()}
      className={shuffle ? TOGGLED : 'text-muted'}
    >
      <ShuffleIcon />
    </IconButton>
  );
}

export function RepeatButton() {
  const { t } = useTranslation();
  const repeat = usePlayer((state) => state.queue.repeat);
  return (
    <IconButton
      label={t(`player.repeat.${repeat}`)}
      onClick={() => player.cycleRepeat()}
      className={repeat === 'off' ? 'text-muted' : TOGGLED}
    >
      {repeat === 'one' ? <RepeatOneIcon /> : <RepeatIcon />}
    </IconButton>
  );
}

export function PreviousButton() {
  const { t } = useTranslation();
  return (
    <IconButton label={t('player.previous')} onClick={() => player.previous()}>
      <PreviousIcon className="size-7" />
    </IconButton>
  );
}

export function NextButton() {
  const { t } = useTranslation();
  const atEnd = usePlayer(
    ({ queue }) => queue.items.length === 0 || (queue.repeat !== 'all' && queue.index === queue.items.length - 1),
  );
  return (
    <IconButton label={t('player.next')} disabled={atEnd} onClick={() => player.next()}>
      <NextIcon className="size-7" />
    </IconButton>
  );
}
