import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getDance } from '@/domain/dances';
import { formatTime } from '@/domain/format';
import { Button, IconButton } from '@/ui/Button';
import { DanceLogo } from '@/ui/DanceLogo';
import { NextIcon, PlayIcon, PreviousIcon, StopIcon } from '@/ui/icons';
import { SegmentedProgress } from '@/ui/SegmentedProgress';
import { ConfirmSheet } from '@/ui/Sheet';
import { TogglePlayback } from '@/ui/TogglePlayback';
import { simulation, useSimulation } from '../simulation';
import type { SimulationSong } from '../SimulationController';
import { shownDance, useSimulationPosition } from '../useSimulationPosition';

export function RunningView() {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const waitingForTap = useSimulation((state) => state.phase === 'ready');
  const playing = useSimulation((state) => state.playing);
  const mono = useSimulation((state) => state.mono);
  const restSoundFailed = useSimulation((state) => state.restSoundFailed);
  const songs = useSimulation((state) => state.songs);
  const position = useSimulationPosition();
  if (!position) return null;

  const { resting, song, next, remaining } = position;
  const discipline = getDance(song.danceId).discipline;
  return (
    <div className="mx-auto max-w-xl">
      <div className="flex items-center gap-4">
        <DanceLogo danceId={shownDance(position)} className="size-24 sm:size-32" />
        <div role="status" className="min-w-0 flex-1">
          <p className="text-sm text-muted">{t('simulator.danceOf', { current: position.dance + 1, total: songs.length })}</p>
          <h1 className={`mt-1 font-display text-4xl leading-tight font-extrabold ${resting ? '' : discipline === 'latin' ? 'text-latin' : 'text-standard'}`}>
            {resting ? t('simulator.rest') : t(`dances.${song.danceId}`)}
          </h1>
          <p className="mt-1 truncate text-muted">{resting ? t('simulator.restHint') : songLine(song)}</p>
        </div>
      </div>

      <p className="mt-8">
        <span className="block text-sm text-muted">{t(resting ? 'simulator.restRemaining' : 'simulator.danceRemaining')}</span>
        <span className="tabular font-display text-6xl leading-tight font-bold" data-testid="remaining">
          {formatTime(remaining)}
        </span>
      </p>

      <SegmentedProgress
        label={t('simulator.overall')}
        segments={position.timeline.segments.map(({ kind, dance, startFrame, endFrame }) => ({
          seconds: (endFrame - startFrame) / position.timeline.sampleRate,
          tone: kind === 'rest' ? 'gap' : songs[dance]!.danceId,
        }))}
        currentTime={position.currentTime}
      />

      {waitingForTap ? (
        <div className="mt-6">
          <p role="alert" className="mb-3 text-muted">
            {t('simulator.readyBody')}
          </p>
          <Button className="w-full" icon={<PlayIcon />} onClick={() => simulation.toggle()}>
            {t('simulator.readyStart')}
          </Button>
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-center gap-6">
          <IconButton label={t('simulator.previousDance')} onClick={() => simulation.previous()}>
            <PreviousIcon className="size-7" />
          </IconButton>
          <TogglePlayback large playing={playing} onToggle={() => simulation.toggle()} />
          <IconButton label={t('simulator.skipDance')} disabled={!next} onClick={() => simulation.skip()}>
            <NextIcon className="size-7" />
          </IconButton>
        </div>
      )}

      <div className="mt-8 border-t border-line pt-4">
        <p className="text-sm text-muted">{t('simulator.next')}</p>
        {next ? (
          <div className="mt-2 flex items-center gap-3">
            <DanceLogo danceId={next.danceId} className="size-12" />
            <div className="min-w-0">
              <p className="font-display text-xl leading-tight font-bold">{t(`dances.${next.danceId}`)}</p>
              <p className="truncate text-muted">{songLine(next)}</p>
            </div>
          </div>
        ) : (
          <p>{t('simulator.lastDance')}</p>
        )}
      </div>
      {mono && <p className="mt-4 text-sm text-muted">{t('simulator.mono')}</p>}
      {restSoundFailed && <p className="mt-4 text-sm text-muted">{t('simulator.restSoundFailed')}</p>}
      <Button variant="dangerOutline" className="mt-8 w-full" icon={<StopIcon />} onClick={() => setConfirming(true)}>
        {t('simulator.cancel')}
      </Button>
      {confirming && (
        <ConfirmSheet
          title={t('simulator.cancelTitle')}
          body={t('simulator.cancelBody')}
          confirmLabel={t('simulator.cancelConfirm')}
          dismissLabel={t('simulator.keepGoing')}
          onConfirm={() => simulation.cancel()}
          onClose={() => setConfirming(false)}
        />
      )}
    </div>
  );
}

const songLine = ({ title, artist }: SimulationSong) => (artist ? `${title} · ${artist}` : title);
