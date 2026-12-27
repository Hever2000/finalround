import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getDance } from '@/domain/dances';
import { formatTime } from '@/domain/format';
import type { RoutinePosition, RoutineRun } from '@/domain/routineRun';
import { Button, IconButton } from '@/ui/Button';
import { CloseIcon, NextIcon, PlayIcon, PreviousIcon, StopIcon } from '@/ui/icons';
import { SegmentedProgress } from '@/ui/SegmentedProgress';
import { SpeedControl } from '@/ui/SpeedControl';
import { ConfirmSheet } from '@/ui/Sheet';
import { TogglePlayback } from '@/ui/TogglePlayback';
import { useFolderName } from '@/features/library';
import { routine, useRoutine } from '../routine';
import { useBlockName } from '../useBlockName';
import { useItemName } from '../useItemName';
import { useRoutinePosition } from '../useRoutinePosition';
import { ActivityArt } from './ActivityArt';
import { ChangeSong } from './ChangeSong';

export function RunningView({ onCancel }: { onCancel: () => void }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const { phase, name, run, playing, rate, mono, restSoundFailed, skipped } = useRoutine((state) => state);
  const position = useRoutinePosition();
  const itemName = useItemName(run);
  if (!position) return null;
  const waitingForTap = phase === 'ready';
  const isFinal = position.block.kind === 'final';
  return (
    <div className="mx-auto max-w-xl">
      {name && <p className="mb-3 truncate text-sm font-medium text-muted">{name}</p>}
      <CurrentActivity run={run} position={position} />

      <p className="mt-6">
        <span className="block text-sm text-muted">{t('simulator.danceRemaining')}</span>
        <span className="tabular font-display text-7xl leading-none font-bold" data-testid="remaining">
          {formatTime(Math.ceil(position.blockRemainingSec))}
        </span>
      </p>
      <SegmentedProgress
        label={t('routine.overall')}
        segments={run.blocks.flatMap((block, index) => {
          const seconds = run.blockSec[index] ?? 0;
          // Una actividad salteada apenas empezó no ocupa lugar.
          return seconds > 0 ? [{ seconds, tone: block.kind === 'dance' ? block.danceId : block.kind === 'playlist' ? 'folder' : null }] : [];
        })}
        currentTime={position.elapsedSec}
      />
      {skipped && (
        <div role="alert" className="mt-4 flex items-center gap-2 rounded-md bg-raised py-1 pr-1 pl-3 text-sm">
          <p className="min-w-0 flex-1 break-words">{t('routine.skipped', { title: itemName(skipped) })}</p>
          <IconButton label={t('common.close')} onClick={() => routine.dismissSkipped()}>
            <CloseIcon className="size-5" />
          </IconButton>
        </div>
      )}

      {waitingForTap ? (
        <div className="mt-6">
          <p role="alert" className="mb-3 text-muted">
            {t('routine.readyBody')}
          </p>
          <Button className="w-full" icon={<PlayIcon />} onClick={() => routine.toggle()}>
            {t('simulator.readyStart')}
          </Button>
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-center gap-6">
          <IconButton label={t('routine.restartBlock')} onClick={() => routine.restartBlock()}>
            <PreviousIcon className="size-7" />
          </IconButton>
          <TogglePlayback large playing={playing} onToggle={() => routine.toggle()} />
          <IconButton label={t('routine.skipBlock')} onClick={() => routine.skipBlock()}>
            <NextIcon className="size-7" />
          </IconButton>
        </div>
      )}
      {!waitingForTap && !isFinal && (
        <div className="mt-4">
          {!playing && (
            <p role="status" className="mb-2 text-center text-sm text-muted">
              {t('routine.clockRunning')}
            </p>
          )}
          <ChangeSong position={position} />
          <SpeedControl rate={rate} target={routine} />
        </div>
      )}

      <NextActivity run={run} position={position} />
      {mono && <p className="mt-4 text-sm text-muted">{t('simulator.mono')}</p>}
      {restSoundFailed && <p className="mt-4 text-sm text-muted">{t('simulator.restSoundFailed')}</p>}
      {waitingForTap ? (
        <Button variant="plain" className="mt-4 -ml-4 text-muted" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      ) : (
        <Button variant="dangerOutline" className="mt-8 w-full" icon={<StopIcon />} onClick={() => setConfirming(true)}>
          {t('routine.finish')}
        </Button>
      )}
      {confirming && (
        <ConfirmSheet
          title={t('routine.finishTitle')}
          body={t('routine.finishBody')}
          confirmLabel={t('routine.finish')}
          dismissLabel={t('simulator.keepGoing')}
          onConfirm={() => routine.finish()}
          onClose={() => setConfirming(false)}
        />
      )}
    </div>
  );
}

interface ActivityProps {
  run: RoutineRun;
  position: RoutinePosition;
}

/** Lo que suena, grande: se tiene que leer desde la pista. En una final, el baile. */
function CurrentActivity({ run, position }: ActivityProps) {
  const { t } = useTranslation();
  const nameOf = useBlockName(run.blocks);
  const folderName = useFolderName();
  const { block, song, nextSong, resting, segment } = position;
  const isFinal = block.kind === 'final';
  const dance = isFinal ? song.danceId : block.kind === 'dance' ? block.danceId : null;
  const title = resting ? t('simulator.rest') : dance ? t(`dances.${dance}`) : nameOf(block);
  const color = block.kind === 'playlist' ? 'text-folder' : resting || !dance ? '' : getDance(dance).discipline === 'latin' ? 'text-latin' : 'text-standard';
  const songLine = resting && nextSong?.danceId
    ? t('simulator.nextDance', { dance: t(`dances.${nextSong.danceId}`) })
    : [song.title, song.artist].filter(Boolean).join(' · ');
  return (
    <div className="flex items-center gap-4">
      <ActivityArt position={position} size="image" className="size-28 sm:size-36" />
      <div className="min-w-0 flex-1">
        <p className="text-sm break-words text-muted">
          {t('routine.activityOf', { current: position.blockIndex + 1, total: run.blocks.length })}
          {block.kind === 'playlist' && ` · ${folderName({ name: block.origin.folderName })}`}
        </p>
        <div role="status">
          <h1 className={`mt-1 font-display text-4xl leading-none font-extrabold break-words ${color}`}>{title}</h1>
          <p className="mt-1.5 line-clamp-2 break-words text-muted">{songLine}</p>
        </div>
        {isFinal && (
          <p className="tabular mt-1 text-sm">
            {nameOf(block)} · {t('simulator.danceOf', { current: (segment?.dance ?? 0) + 1, total: block.setup.slots.length })} ·{' '}
            {formatTime(Math.ceil(position.songRemainingSec))}
          </p>
        )}
      </div>
    </div>
  );
}

function NextActivity({ run, position: { nextBlock } }: ActivityProps) {
  const { t } = useTranslation();
  const nameOf = useBlockName(run.blocks);
  const seconds = nextBlock ? (run.blockSec[run.blocks.indexOf(nextBlock)] ?? 0) : 0;
  return (
    <div className="mt-6 border-t border-line pt-4">
      <p className="text-sm text-muted">{t('simulator.next')}</p>
      {nextBlock ? (
        <p className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-display text-xl font-bold">{nameOf(nextBlock)}</span>
          <span className="tabular text-sm text-muted">{formatTime(Math.round(seconds))}</span>
        </p>
      ) : (
        <p>{t('routine.lastActivity')}</p>
      )}
    </div>
  );
}
