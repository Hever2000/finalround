import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DISCIPLINES } from '@/domain/dances';
import { formatTime } from '@/domain/format';
import {
  DEFAULT_DURATION_SEC,
  DURATION_LIMITS,
  FADE_LIMITS,
  REST_LIMITS,
  applyDurationToAll,
  resolveSlots,
  totalSeconds,
  type ResolvedSlot,
} from '@/domain/simulation';
import { useLibrary } from '@/features/library';
import { Button } from '@/ui/Button';
import { AlertIcon, PlayIcon } from '@/ui/icons';
import { PageHeader, SectionTitle } from '@/ui/Page';
import { Segmented } from '@/ui/Segmented';
import { simulation, useSimulation } from '../simulation';
import { selectDiscipline, updateSetup, useSetupStore } from '../setupStore';
import { DurationField } from './DurationField';
import { SavedSetups } from './SavedSetups';
import { SlotList } from './SlotList';

export function SetupView() {
  const { t } = useTranslation();
  const setup = useSetupStore((state) => state.drafts[state.discipline]);
  const library = useLibrary();
  if (!library) return null;
  const slots = resolveSlots(setup, library.tracks);

  return (
    <>
      <PageHeader title={t('simulator.title')} actions={<DisciplineSwitch />} />
      <FailureNotice />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <SlotList setup={setup} slots={slots} tracks={library.tracks} />
        <div className="space-y-8">
          <Timing />
          <StartPanel slots={slots} />
          <SavedSetups setup={setup} />
        </div>
      </div>
    </>
  );
}

function DisciplineSwitch() {
  const { t } = useTranslation();
  const selected = useSetupStore((state) => state.discipline);
  return (
    <Segmented
      label={t('simulator.discipline')}
      options={DISCIPLINES.map((discipline) => ({ value: discipline, text: t(`disciplines.${discipline}`) }))}
      value={selected}
      onChange={selectDiscipline}
    />
  );
}

function FailureNotice() {
  const { t } = useTranslation();
  const failure = useSimulation((state) => state.failure);
  if (!failure) return null;
  return (
    <div role="alert" className="mb-6 flex items-center gap-3 rounded-md bg-raised p-3 text-sm">
      <AlertIcon className="size-5 shrink-0 text-danger" />
      <p>{t(`simulator.failures.${failure.kind}`, { title: 'title' in failure ? failure.title : '' })}</p>
    </div>
  );
}

function Timing() {
  const { t } = useTranslation();
  const { fadeSec, restSec } = useSetupStore((state) => state.drafts[state.discipline]);
  const [duration, setDuration] = useState(DEFAULT_DURATION_SEC);
  return (
    <section>
      <SectionTitle>{t('simulator.timing')}</SectionTitle>
      <DurationField label={t('simulator.duration')} value={duration} limits={DURATION_LIMITS} step={5} onChange={setDuration} />
      <Button variant="secondary" className="mb-2 w-full" onClick={() => updateSetup((setup) => applyDurationToAll(setup, duration))}>
        {t('simulator.applyToAll')}
      </Button>
      <DurationField
        label={t('simulator.fade')}
        value={fadeSec}
        limits={FADE_LIMITS}
        step={1}
        onChange={(seconds) => updateSetup((setup) => ({ ...setup, fadeSec: seconds }))}
      />
      <DurationField
        label={t('simulator.restBetween')}
        value={restSec}
        limits={REST_LIMITS}
        step={5}
        onChange={(seconds) => updateSetup((setup) => ({ ...setup, restSec: seconds }))}
      />
    </section>
  );
}

function StartPanel({ slots }: { slots: readonly ResolvedSlot[] }) {
  const { t } = useTranslation();
  const { fadeSec, restSec } = useSetupStore((state) => state.drafts[state.discipline]);
  const songs = slots.flatMap(({ track, danceId, durationSec, playsSec }) =>
    track ? [{ trackId: track.id, danceId, title: track.title, artist: track.artist, durationSec, playsSec }] : [],
  );
  const pending = slots.length - songs.length;
  const total = totalSeconds(
    slots.map((slot) => slot.playsSec),
    restSec,
  );
  return (
    <section>
      <p className="flex items-baseline justify-between">
        <span className="text-muted">{t('simulator.total')}</span>
        <span className="tabular font-display text-3xl font-bold" data-testid="total-time">
          {formatTime(Math.round(total))}
        </span>
      </p>
      <Button
        className="mt-3 w-full"
        icon={<PlayIcon />}
        disabled={pending > 0}
        onClick={() => simulation.start({ songs, fadeSec, restSec })}
      >
        {t('simulator.start')}
      </Button>
      {pending > 0 && <p className="mt-2 text-sm text-muted">{t('simulator.pending', { count: pending })}</p>}
    </section>
  );
}
