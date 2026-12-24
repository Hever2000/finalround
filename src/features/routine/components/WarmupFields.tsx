import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WARMUP_LIMITS, setWarmup, type WarmupBlock } from '@/domain/routine';
import type { Track } from '@/domain/track';
import { Artwork } from '@/features/artwork';
import { AddTracksSheet, openImport } from '@/features/library';
import { Button, IconButton } from '@/ui/Button';
import { DurationField } from '@/ui/DurationField';
import { CloseIcon, PlusIcon } from '@/ui/icons';
import { updateRoutine } from '../draftStore';

interface WarmupFieldsProps {
  block: WarmupBlock;
  tracks: readonly Track[];
}

/** Duración y canciones del calentamiento. */
export function WarmupFields({ block, tracks }: WarmupFieldsProps) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const { durationSec, trackIds } = block;
  const edit = (change: Partial<Pick<WarmupBlock, 'durationSec' | 'trackIds'>>) =>
    updateRoutine((plan) => setWarmup(plan, { durationSec, trackIds, ...change }, tracks));
  const songs = trackIds.map((id) => ({ id, track: tracks.find((track) => track.id === id) ?? null }));
  return (
    <>
      <DurationField
        label={t('simulator.duration')}
        value={durationSec}
        limits={WARMUP_LIMITS}
        step={60}
        unitSec={60}
        onChange={(seconds) => edit({ durationSec: seconds })}
      />
      <ul>
        {songs.map(({ id, track }) => {
          const title = track?.title ?? t('player.deletedTrack');
          return (
            <li key={id} className="flex min-h-13 items-center gap-3">
              <Artwork track={track} />
              <span className={`min-w-0 flex-1 truncate ${track ? '' : 'text-danger'}`}>{title}</span>
              <IconButton
                label={t('routine.removeSong', { title })}
                className="text-muted"
                onClick={() => edit({ trackIds: trackIds.filter((other) => other !== id) })}
              >
                <CloseIcon className="size-5" />
              </IconButton>
            </li>
          );
        })}
      </ul>
      <p className={`mt-1 text-sm ${trackIds.length > 0 ? 'text-muted' : 'text-danger'}`}>
        {t(trackIds.length > 0 ? 'routine.warmupHint' : 'routine.problems.warmupNoSongs')}
      </p>
      <Button
        variant="secondary"
        className="mt-3 w-full"
        icon={<PlusIcon />}
        onClick={() => (tracks.length > 0 ? setAdding(true) : openImport())}
      >
        {t(tracks.length > 0 ? 'collection.addSongs' : 'library.importSongs')}
      </Button>
      {adding && (
        <AddTracksSheet
          title={t('routine.warmupSongs')}
          tracks={tracks.filter(({ id }) => !trackIds.includes(id))}
          emptyText={t('collection.nothingToAdd')}
          onAdd={async (added) => edit({ trackIds: [...trackIds, ...added] })}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
