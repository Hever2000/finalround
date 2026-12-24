import { useTranslation } from 'react-i18next';
import { BUILTIN_SOUNDS, SILENCE, type RestSound } from '@/domain/restSound';
import type { Track } from '@/domain/track';
import { openImport } from '@/features/library';
import { Button } from '@/ui/Button';
import { CheckIcon, ImportIcon } from '@/ui/icons';
import { Sheet } from '@/ui/Sheet';
import { updateSetup } from '../setupStore';
import { TrackChoices } from './TrackChoices';

interface RestSoundSheetProps {
  value: RestSound;
  tracks: readonly Track[];
  onClose: () => void;
}

/** Qué se escucha entre baile y baile. Elegir cierra el panel. */
export function RestSoundSheet({ value, tracks, onClose }: RestSoundSheetProps) {
  const { t } = useTranslation();
  const pick = (restSound: RestSound) => {
    updateSetup((setup) => ({ ...setup, restSound }));
    onClose();
  };
  return (
    <Sheet title={t('simulator.restSound')} onClose={onClose}>
      <p className="mb-3 text-sm text-muted">{t('simulator.restSoundHint')}</p>
      <Choice text={t('simulator.restSounds.silence')} selected={value.kind === 'silence'} onPick={() => pick(SILENCE)} />
      {BUILTIN_SOUNDS.map(({ id }) => (
        <Choice
          key={id}
          text={t(`simulator.restSounds.${id}`)}
          selected={value.kind === 'builtin' && value.id === id}
          onPick={() => pick({ kind: 'builtin', id })}
        />
      ))}
      <h3 className="mt-4 mb-2 border-t border-line pt-4 font-display text-lg font-bold">{t('simulator.restSoundOwn')}</h3>
      {/* Se abre encima: al terminar, la canción nueva ya está en esta lista. */}
      <Button variant="secondary" className="mb-4 w-full" icon={<ImportIcon />} onClick={() => openImport()}>
        {t('library.importSongs')}
      </Button>
      {tracks.length === 0 ? (
        <p className="text-muted">{t('simulator.restSoundOwnEmpty')}</p>
      ) : (
        <TrackChoices
          tracks={tracks}
          selectedId={value.kind === 'track' ? value.trackId : null}
          onPick={(trackId) => pick({ kind: 'track', trackId })}
        />
      )}
    </Sheet>
  );
}

function Choice({ text, selected, onPick }: { text: string; selected: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className={`-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 text-left font-medium hover:bg-raised ${selected ? 'bg-raised' : ''}`}
    >
      <span className="flex-1">{text}</span>
      {selected && <CheckIcon className="size-5 shrink-0" />}
    </button>
  );
}
