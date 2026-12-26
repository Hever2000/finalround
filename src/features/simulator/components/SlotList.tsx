import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DanceId } from '@/domain/dances';
import { endsAtHighlight, type HighlightNumber } from '@/domain/highlights';
import { formatTime } from '@/domain/format';
import { tracksOfDance } from '@/domain/library';
import {
  editSlot,
  isDefaultOrder,
  moveSlot,
  pickRandomTrack,
  randomizeSlots,
  resetOrder,
  type ResolvedSlot,
  type SimulationSetup,
} from '@/domain/simulation';
import type { Track } from '@/domain/track';
import { openImport } from '@/features/library';
import { Button, IconButton } from '@/ui/Button';
import { DanceLogo } from '@/ui/DanceLogo';
import { ImportIcon, ShuffleIcon } from '@/ui/icons';
import { SectionTitle } from '@/ui/Page';
import { SortableList } from '@/ui/SortableList';
import { updateSetup } from '../setupStore';
import { SlotSheet } from './SlotSheet';

interface SlotListProps {
  setup: SimulationSetup;
  slots: readonly ResolvedSlot[];
  tracks: readonly Track[];
}

export function SlotList({ setup, slots, tracks }: SlotListProps) {
  const { t } = useTranslation();
  const [openDance, setOpenDance] = useState<DanceId | null>(null);
  const openSlot = slots.find((slot) => slot.danceId === openDance);
  const entries = slots.map((slot) => ({ id: slot.danceId, title: t(`dances.${slot.danceId}`), slot }));

  return (
    <section>
      <SectionTitle
        action={
          !isDefaultOrder(setup) && (
            <Button variant="plain" className="px-2 text-muted" onClick={() => updateSetup(resetOrder)}>
              {t('simulator.resetOrder')}
            </Button>
          )
        }
      >
        {t('simulator.dances')}
      </SectionTitle>
      <SortableList entries={entries} onMove={(from, to) => updateSetup((current) => moveSlot(current, from, to))}>
        {({ slot }, handle) => (
          <SlotRow
            slot={slot}
            highlight={endsAtHighlight(slot.danceId) ? setup.highlight : null}
            handle={handle}
            hasTracks={tracksOfDance(tracks, slot.danceId).length > 0}
            onOpen={() => setOpenDance(slot.danceId)}
            onRandom={() => {
              const track = pickRandomTrack(tracks, slot.danceId, Math.random, slot.trackId);
              updateSetup((current) => editSlot(current, slot.danceId, { trackId: track?.id ?? null }));
            }}
          />
        )}
      </SortableList>
      <Button
        variant="secondary"
        className="mt-3 w-full"
        icon={<ShuffleIcon />}
        onClick={() => updateSetup((current) => randomizeSlots(current, tracks))}
      >
        {t('simulator.randomAll')}
      </Button>
      {openSlot && <SlotSheet slot={openSlot} tracks={tracks} onClose={() => setOpenDance(null)} />}
    </section>
  );
}

interface SlotRowProps {
  slot: ResolvedSlot;
  /** Con cuál termina. `null`: termina por duración. */
  highlight: HighlightNumber | null;
  handle: ReactNode;
  hasTracks: boolean;
  onOpen: () => void;
  onRandom: () => void;
}

function SlotRow({ slot, highlight, handle, hasTracks, onOpen, onRandom }: SlotRowProps) {
  const { t } = useTranslation();
  const dance = t(`dances.${slot.danceId}`);
  const detail = !hasTracks
    ? t('simulator.noSongs')
    : slot.track
      ? slot.track.title
      : t(slot.missing ? 'simulator.missingSong' : 'simulator.chooseSong');
  const unclear = slot.highlightStatus === 'unclear';
  const highlightText =
    highlight === null
      ? null
      : unclear
        ? t('simulator.highlightUnclear', { time: formatTime(Math.round(slot.playsSec)) })
        : slot.highlightStatus === 'pending'
          ? t('simulator.highlightPending')
          : t('simulator.highlightEnding', { order: t(`simulator.highlightOrder.${highlight}`) });
  return (
    <div className="flex items-center" data-testid={`slot-${slot.danceId}`}>
      {handle}
      <button
        type="button"
        aria-label={t('simulator.editDance', { dance, detail })}
        onClick={onOpen}
        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-surface"
      >
        <DanceLogo danceId={slot.danceId} className="size-12" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-lg leading-tight font-bold">{dance}</span>
          <span className={`block text-sm ${slot.missing ? 'text-danger' : 'truncate text-muted'}`}>{detail}</span>
          {highlightText && <span className={`block text-sm ${unclear ? 'text-danger' : 'text-muted'}`}>{highlightText}</span>}
          {slot.short && highlight === null && (
            <span className="block text-sm text-danger">{t('simulator.shortSong', { time: formatTime(slot.playsSec) })}</span>
          )}
        </span>
        <span className="tabular text-sm font-semibold">{formatTime(highlight === null ? slot.durationSec : Math.round(slot.playsSec))}</span>
      </button>
      {hasTracks ? (
        <IconButton label={t('simulator.randomOne', { dance })} className="text-muted" onClick={onRandom}>
          <ShuffleIcon />
        </IconButton>
      ) : (
        <IconButton label={t('simulator.importDance', { dance })} onClick={() => openImport({ danceId: slot.danceId })}>
          <ImportIcon />
        </IconButton>
      )}
    </div>
  );
}
