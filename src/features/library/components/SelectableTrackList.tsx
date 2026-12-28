import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setDanceOf } from '@/core/db';
import type { DanceId } from '@/domain/dances';
import type { Track } from '@/domain/track';
import { Artwork } from '@/features/artwork';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { AddToCollectionSheet } from '../sheets/AddToCollectionSheet';
import { DanceSelect } from './DanceSelect';
import { TrackList, type TrackListProps } from './TrackList';
import { sameRow } from './TrackRow';

/** Lista de temas que también permite cambiar varios a la vez. */
export function SelectableTrackList(props: TrackListProps) {
  const { t } = useTranslation();
  const [selecting, setSelecting] = useState(false);
  if (selecting) return <TrackSelection tracks={props.tracks} onDone={() => setSelecting(false)} />;
  return (
    <>
      <div className="-mt-3 mb-1 flex justify-end">
        <Button variant="plain" className="-mr-4 text-muted" onClick={() => setSelecting(true)}>
          {t('selection.start')}
        </Button>
      </div>
      <TrackList {...props} />
    </>
  );
}

function TrackSelection({ tracks, onDone }: { tracks: readonly Track[]; onDone: () => void }) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [sheet, setSheet] = useState<'dance' | 'collect' | null>(null);
  // Un tema puede salir de la lista mientras está marcado.
  const ids = tracks.filter((track) => selected.has(track.id)).map((track) => track.id);
  const allSelected = ids.length === tracks.length;

  // Siempre la misma función: marcar una canción no vuelve a dibujar las demás.
  const toggle = useCallback((id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  return (
    <>
      <div className="sticky top-0 z-10 -mx-2 mb-2 rounded-b-md bg-surface px-3 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-3">
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="font-medium">
            {t('selection.count', { count: ids.length })}
          </p>
          <div className="-mr-3 flex">
            <Button variant="plain" className="px-3" onClick={() => setSelected(new Set(allSelected ? [] : tracks.map((track) => track.id)))}>
              {t(allSelected ? 'selection.none' : 'selection.all')}
            </Button>
            <Button variant="plain" className="px-3" onClick={onDone}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
        <div className="mt-1 grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled={ids.length === 0} onClick={() => setSheet('dance')}>
            {t('selection.changeDance')}
          </Button>
          <Button variant="secondary" disabled={ids.length === 0} onClick={() => setSheet('collect')}>
            {t('selection.addTo')}
          </Button>
        </div>
      </div>
      <ul>
        {tracks.map((track) => (
          <SelectionRow key={track.id} track={track} checked={selected.has(track.id)} onToggle={toggle} />
        ))}
      </ul>
      {sheet === 'dance' && (
        <DanceSheet
          trackIds={ids}
          onClose={(changed) => {
            setSheet(null);
            if (changed) onDone();
          }}
        />
      )}
      {sheet === 'collect' && (
        <AddToCollectionSheet
          trackIds={ids}
          onClose={(added) => {
            setSheet(null);
            if (added) onDone();
          }}
        />
      )}
    </>
  );
}

interface SelectionRowProps {
  track: Track;
  checked: boolean;
  onToggle: (trackId: string) => void;
}

const SelectionRow = memo(function SelectionRow({ track, checked, onToggle }: SelectionRowProps) {
  const { t } = useTranslation();
  return (
    <li className="[contain-intrinsic-size:auto_60px] [content-visibility:auto]">
      <label className="flex min-h-15 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={() => onToggle(track.id)}
          className="ml-1 size-5 shrink-0 accent-(--action)"
        />
        <Artwork track={track} className="size-11" />
        <span className="min-w-0">
          <span className="block truncate font-medium">{track.title}</span>
          <span className="block truncate text-sm text-muted">
            {track.danceId ? t(`dances.${track.danceId}`) : t('library.noDance')}
          </span>
        </span>
      </label>
    </li>
  );
}, sameRow);

function DanceSheet({ trackIds, onClose }: { trackIds: readonly string[]; onClose: (changed: boolean) => void }) {
  const { t } = useTranslation();
  // Sin nada elegido no se guarda: "Sin baile" le quitaría el baile a todas.
  const [danceId, setDanceId] = useState<DanceId | null>();
  const count = trackIds.length;

  const save = async () => {
    if (danceId === undefined) return;
    try {
      await setDanceOf(trackIds, danceId);
      showToast(t('selection.danceChanged', { count }));
      onClose(true);
    } catch {
      showToast(t('track.saveFailed'));
      onClose(false);
    }
  };

  return (
    <Sheet
      title={t('selection.changeDance')}
      onClose={() => onClose(false)}
      footer={
        <>
          <Button variant="secondary" onClick={() => onClose(false)}>
            {t('common.cancel')}
          </Button>
          <Button disabled={danceId === undefined} onClick={() => void save()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-muted">{t('selection.count', { count })}</p>
      <DanceSelect label={t('track.dance')} value={danceId} onChange={setDanceId} />
    </Sheet>
  );
}
