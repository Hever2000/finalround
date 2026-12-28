import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { searchTracks, sortByTitle } from '@/domain/library';
import type { Track } from '@/domain/track';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Sheet';
import { SearchBox } from '../components/SearchBox';
import { TrackCheck } from '../components/TrackCheck';

interface AddTracksSheetProps {
  title: string;
  /** Qué canciones se ofrecen, si no es evidente. */
  hint?: string;
  /** Las que se pueden agregar. */
  tracks: readonly Track[];
  emptyText: string;
  onAdd: (trackIds: readonly string[]) => Promise<void>;
  onClose: () => void;
}

/** Elegir varias canciones de la biblioteca para sumarlas a una lista o a un baile. */
export function AddTracksSheet({ title, hint, tracks, emptyText, onAdd, onClose }: AddTracksSheetProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  // Sin esto, un doble toque guarda y avisa dos veces.
  const saving = useRef(false);
  const candidates = sortByTitle(tracks);
  const visible = searchTracks(candidates, query);
  // Una canción puede dejar de estar disponible mientras está marcada.
  const ids = candidates.filter((track) => selected.has(track.id)).map((track) => track.id);

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  };

  const add = async () => {
    if (saving.current) return;
    saving.current = true;
    setFailed(false);
    try {
      await onAdd(ids);
      onClose();
    } catch {
      // Acá adentro: un aviso general quedaría tapado por el panel.
      setFailed(true);
    } finally {
      saving.current = false;
    }
  };

  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        ids.length > 0 && (
          <>
            {failed && (
              <p role="alert" className="w-full text-sm text-danger">
                {t('track.saveFailed')}
              </p>
            )}
            <Button onClick={() => void add()}>{t('collection.addSelected', { count: ids.length })}</Button>
          </>
        )
      }
    >
      {candidates.length === 0 ? (
        <p className="text-muted">{emptyText}</p>
      ) : (
        <>
          {hint && <p className="mb-4 text-sm text-muted">{hint}</p>}
          <SearchBox value={query} onChange={setQuery} />
          {visible.length === 0 && <p className="text-muted">{t('library.noResults', { query })}</p>}
          <ul>
            {visible.map((track) => (
              // El margen es para que no se recorte el borde del foco.
              <li key={track.id} className="-mx-1 px-1 [contain-intrinsic-size:auto_52px] [content-visibility:auto]">
                <TrackCheck track={track} checked={selected.has(track.id)} onToggle={() => toggle(track.id)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
