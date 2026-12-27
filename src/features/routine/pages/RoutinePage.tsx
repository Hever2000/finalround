import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router';
import { overwriteRoutine, saveNewRoutine } from '@/core/db';
import { formatTime } from '@/domain/format';
import {
  blockSeconds,
  isTimed,
  listedTracks,
  missingSongs,
  moveBlock,
  removeBlock,
  type RoutineBlock,
  type TimedBlock,
} from '@/domain/routine';
import type { Track } from '@/domain/track';
import { useFolderName } from '@/features/library';
import { useSimulationActive } from '@/features/simulator';
import { Button, buttonClass } from '@/ui/Button';
import { PlayIcon, TrashIcon } from '@/ui/icons';
import { NameSheet } from '@/ui/NameSheet';
import { PageHeader } from '@/ui/Page';
import { Sheet, SheetAction } from '@/ui/Sheet';
import { SortableList } from '@/ui/SortableList';
import { showToast } from '@/ui/toast';
import { BlockArt } from '../components/BlockArt';
import { DanceTime } from '../components/DanceTimes';
import { FinalSheet } from '../components/FinalSheet';
import { PlaylistSongs } from '../components/PlaylistSongs';
import { ProblemList } from '../components/ProblemList';
import { ShareEqually, SpareTime } from '../components/SpareTime';
import { WarmupFields } from '../components/WarmupFields';
import { saveDraft, updateRoutine } from '../draftStore';
import { routine, useRoutineActive } from '../routine';
import { useBlockName } from '../useBlockName';
import { useEditedRoutine, type EditedRoutine } from '../useEditedRoutine';

/** El resumen: todo lo que va a sonar, en orden, para ajustarlo antes de empezar. */
export function RoutinePage() {
  const { t } = useTranslation();
  const edited = useEditedRoutine();
  if (!edited) return null;
  if (edited.plan.blocks.length === 0) return <Navigate to="/training/setup" replace />;
  const { plan, saved, unsaved } = edited;
  return (
    <>
      <PageHeader
        title={saved?.name ?? t('routine.new')}
        backTo="/training/full"
        meta={unsaved ? t(saved ? 'routine.unsavedChanges' : 'routine.unsaved') : t('routine.minutes', { value: plan.totalSec / 60 })}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <BlockList edited={edited} />
        <div>
          <StartPanel edited={edited} />
          <SavePanel edited={edited} />
        </div>
      </div>
    </>
  );
}

function BlockList({ edited }: { edited: EditedRoutine }) {
  const { plan, tracks } = edited;
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<string | null>(null);
  const nameOf = useBlockName(plan.blocks);
  const close = () => setOpenId(null);
  const seconds = plan.blocks.map((block) => blockSeconds(block, tracks));
  const entries = plan.blocks.map((block, index) => ({
    id: block.id,
    title: nameOf(block),
    block,
    seconds: seconds[index]!,
    start: seconds.slice(0, index).reduce((sum, value) => sum + value, 0),
  }));
  const open = plan.blocks.find(({ id }) => id === openId);
  return (
    <section aria-label={t('routine.activities')}>
      <SortableList entries={entries} onMove={(from, to) => updateRoutine((current) => moveBlock(current, from, to))}>
        {({ block, title, start, seconds: lasts }, handle) => (
          <div className="flex items-center" data-testid={`block-${block.id}`}>
            {handle}
            <button
              type="button"
              onClick={() => setOpenId(block.id)}
              className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-surface"
            >
              <BlockArt block={block} className="size-12" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-lg leading-tight font-bold">{title}</span>
                <span className="tabular block text-sm text-muted">
                  <BlockDetail block={block} tracks={tracks} start={start} />
                </span>
              </span>
              <span className="tabular text-sm font-semibold">{formatTime(lasts)}</span>
            </button>
          </div>
        )}
      </SortableList>
      <Link to="/training/setup" viewTransition className={`${buttonClass('secondary')} mt-3 w-full`}>
        {t('routine.changeSetup')}
      </Link>
      {open && isTimed(open) && <TimedSheet block={open} edited={edited} onClose={close} />}
      {open?.kind === 'final' && <FinalSheet block={open} plan={plan} tracks={tracks} onClose={close} />}
      {open?.kind === 'warmup' && (
        <Sheet title={t('routine.warmup')} onClose={close}>
          <WarmupFields block={open} tracks={tracks} />
        </Sheet>
      )}
    </section>
  );
}

function BlockDetail({ block, tracks, start }: { block: RoutineBlock; tracks: readonly Track[]; start: number }) {
  const { t } = useTranslation();
  const folderName = useFolderName();
  const from = t('routine.startsAt', { time: formatTime(start) });
  if (block.kind === 'dance') return from;
  if (block.kind === 'playlist') {
    const count = listedTracks(block, tracks).length;
    if (count === 0) return <span className="text-danger">{t('simulator.noSongs')}</span>;
    return `${from} · ${folderName({ name: block.origin.folderName })} · ${t('common.songs', { count })}`;
  }
  if (block.kind === 'warmup') return `${from} · ${t('common.songs', { count: block.trackIds.length })}`;
  const missing = missingSongs(block.setup, tracks);
  if (missing > 0) return <span className="text-danger">{t('simulator.pending', { count: missing })}</span>;
  return `${from} · ${block.name ?? t(`disciplines.${block.setup.discipline}`)}`;
}

interface TimedSheetProps {
  block: TimedBlock;
  edited: EditedRoutine;
  onClose: () => void;
}

/** Un ritmo o una playlist: cuánto dura y, de una playlist, qué canciones suenan. */
function TimedSheet({ block, edited: { plan, tracks, library }, onClose }: TimedSheetProps) {
  const { t } = useTranslation();
  const nameOf = useBlockName(plan.blocks);
  const isPlaylist = block.kind === 'playlist';
  const alone = plan.blocks.filter(isTimed).length < 2;
  return (
    <Sheet title={nameOf(block)} onClose={onClose}>
      {!alone && <DanceTime block={block} plan={plan} tracks={tracks} />}
      <p className="mt-1 text-sm text-muted">{t(alone ? 'routine.oneDance' : 'routine.danceTimeHint')}</p>
      {isPlaylist && (
        <div className="mt-5">
          <PlaylistSongs block={block} library={library} />
        </div>
      )}
      <div className="mt-3 border-t border-line pt-2">
        <SheetAction
          danger
          icon={<TrashIcon />}
          onClick={() => {
            onClose();
            updateRoutine((current) => removeBlock(current, block.id, tracks));
          }}
        >
          {t(isPlaylist ? 'routine.removePlaylist' : 'routine.removeDance')}
        </SheetAction>
      </div>
    </Sheet>
  );
}

function StartPanel({ edited }: { edited: EditedRoutine }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const simulating = useSimulationActive();
  const running = useRoutineActive();
  const { plan, saved, tracks, balance, problems } = edited;
  return (
    <section>
      <p className="flex items-baseline justify-between">
        <span className="text-muted">{t('simulator.total')}</span>
        <span className="tabular font-display text-3xl font-bold" data-testid="routine-used">
          {formatTime(balance.usedSec)}
        </span>
      </p>
      <SpareTime routine={edited} />
      <ShareEqually routine={edited} />
      <Button
        className="mt-3 w-full"
        icon={<PlayIcon />}
        disabled={problems.length > 0 || simulating || running}
        onClick={() => {
          // Dentro del toque: iOS habilita el audio en ese momento.
          routine.start(plan, saved?.name ?? null, tracks);
          void navigate('/training/run', { viewTransition: true });
        }}
      >
        {t('routine.start')}
      </Button>
      <ProblemList routine={edited} />
      {simulating && <p className="mt-2 text-sm text-muted">{t('routine.simulationRunning')}</p>}
      {running && <p className="mt-2 text-sm text-muted">{t('routine.alreadyRunning')}</p>}
    </section>
  );
}

function SavePanel({ edited: { library, saved, unsaved } }: { edited: EditedRoutine }) {
  const { t } = useTranslation();
  const [naming, setNaming] = useState(false);
  const update = (id: string) => {
    saveDraft(library, (plan) => overwriteRoutine(id, plan).then(() => id))
      .then(() => showToast(t('routine.updated')))
      .catch(() => showToast(t('track.saveFailed')));
  };
  return (
    <div className="mt-3 flex flex-col gap-2">
      {saved && unsaved && (
        <Button variant="secondary" onClick={() => update(saved.id)}>
          {t('routine.update')}
        </Button>
      )}
      <Button variant={saved ? 'plain' : 'secondary'} onClick={() => setNaming(true)}>
        {t(saved ? 'routine.saveAsNew' : 'routine.save')}
      </Button>
      {naming && (
        <NameSheet
          title={t(saved ? 'routine.saveAsNew' : 'routine.save')}
          submitLabel={t('common.save')}
          onSubmit={(name) => saveDraft(library, (plan) => saveNewRoutine(name, plan))}
          onClose={() => setNaming(false)}
        />
      )}
    </div>
  );
}
