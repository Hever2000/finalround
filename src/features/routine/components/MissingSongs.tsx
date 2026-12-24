import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DanceId } from '@/domain/dances';
import { pickFinalSong, type FinalBlock } from '@/domain/routine';
import { resolveSlots } from '@/domain/simulation';
import type { Track } from '@/domain/track';
import { SongPicker } from '@/features/simulator';
import { DanceLogo } from '@/ui/DanceLogo';
import { ForwardIcon } from '@/ui/icons';
import { Sheet } from '@/ui/Sheet';
import { updateRoutine } from '../draftStore';

interface MissingSongsProps {
  block: FinalBlock;
  tracks: readonly Track[];
}

/** Los bailes de la final sin canción. Se eligen acá, sin tocar el resto de la copia. */
export function MissingSongs({ block, tracks }: MissingSongsProps) {
  const { t } = useTranslation();
  const [openDance, setOpenDance] = useState<DanceId | null>(null);
  const pending = resolveSlots(block.setup, tracks).filter(({ track }) => track === null);
  if (pending.length === 0) return null;
  const label = t('routine.missingSongs');
  return (
    <div className="mt-5">
      <p aria-hidden="true" className="mb-1 text-sm font-medium text-muted">
        {label}
      </p>
      <ul aria-label={label}>
        {pending.map(({ danceId, missing }) => (
          <li key={danceId}>
            <button
              type="button"
              onClick={() => setOpenDance(danceId)}
              className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-raised"
            >
              <DanceLogo danceId={danceId} className="size-10" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium break-words">{t(`dances.${danceId}`)}</span>
                <span className={`block text-sm ${missing ? 'text-danger' : 'text-muted'}`}>
                  {t(missing ? 'simulator.missingSong' : 'simulator.chooseSong')}
                </span>
              </span>
              <ForwardIcon className="size-5 shrink-0 text-muted" />
            </button>
          </li>
        ))}
      </ul>
      {openDance && (
        <Sheet title={t(`dances.${openDance}`)} onClose={() => setOpenDance(null)}>
          <SongPicker
            danceId={openDance}
            tracks={tracks}
            selectedId={null}
            onPick={(trackId) => updateRoutine((plan) => pickFinalSong(plan, block.id, openDance, trackId, tracks))}
            onClose={() => setOpenDance(null)}
          />
        </Sheet>
      )}
    </div>
  );
}
