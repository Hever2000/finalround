import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatTime } from '@/domain/format';
import { DanceLogo } from '@/ui/DanceLogo';
import { TogglePlayback } from './components/TogglePlayback';
import { shownDance, useSimulationPosition } from './useSimulationPosition';

/** Ocupa el lugar del mini reproductor mientras hay una simulación. */
export function SimulationBar() {
  const { t } = useTranslation();
  const position = useSimulationPosition();
  const name = position && t(`dances.${position.song.danceId}`);
  const title = !position ? t('simulator.preparingTitle') : position.resting ? t('simulator.rest') : name;
  const detail = position
    ? t('simulator.remaining', { time: formatTime(position.remaining) })
    : t('import.keepOpen');
  return (
    <section
      aria-label={t('simulator.title')}
      className="flex h-(--mini-height) items-center gap-1 border-t border-line bg-surface pr-2 pl-4"
    >
      <Link to="/simulator" viewTransition aria-label={`${t('simulator.open')}: ${title}`} className="flex h-full min-w-0 flex-1 items-center gap-3">
        <DanceLogo danceId={position ? shownDance(position) : null} className="size-11" />
        <span className="min-w-0">
          <span className="block truncate text-[0.9375rem] font-semibold">{title}</span>
          <span className="tabular block truncate text-sm text-muted">{detail}</span>
        </span>
      </Link>
      {position && <TogglePlayback />}
    </section>
  );
}
