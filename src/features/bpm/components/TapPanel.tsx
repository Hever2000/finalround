import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { countUse } from '@/core/usage';
import { getDance } from '@/domain/dances';
import { MIN_TAPS, addTap, tapTempo } from '@/domain/tap';
import { Button } from '@/ui/Button';
import { useBpmStore } from '../bpmStore';
import { TempoResult } from './TempoResult';

const isInteractive = (target: EventTarget | null) =>
  target instanceof Element && target.closest('button, a, input, select, textarea, summary, dialog') !== null;

export function TapPanel() {
  const { t } = useTranslation();
  const danceId = useBpmStore((state) => state.danceId);
  const [taps, setTaps] = useState<readonly number[]>([]);
  const beats = tapTempo(taps);

  const measured = beats !== null;
  useEffect(() => {
    if (measured) countUse('bpmTap');
  }, [measured]);

  // La hora del evento no incluye la demora de la interfaz.
  const tap = useCallback((at: number) => setTaps((current) => addTap(current, at)), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || isInteractive(event.target)) return;
      event.preventDefault();
      tap(event.timeStamp);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tap]);

  return (
    <>
      <button
        type="button"
        onPointerDown={(event) => {
          if (event.button === 0) tap(event.timeStamp);
        }}
        onKeyDown={(event) => {
          if (event.key !== ' ' && event.key !== 'Enter') return;
          event.preventDefault();
          if (!event.repeat) tap(event.timeStamp);
        }}
        // Un lector de pantalla activa el botón sin puntero ni teclas.
        onClick={(event) => {
          if (event.detail === 0) tap(event.timeStamp);
        }}
        className="grid h-32 w-full max-w-xl touch-manipulation place-items-center rounded-xl bg-surface font-display text-2xl font-bold select-none hover:bg-raised active:bg-line"
      >
        {t('bpm.tap.pad')}
      </button>
      <p className="mt-2 max-w-xl text-sm text-muted">
        {danceId ? t('bpm.tap.beatsPerBar', { dance: t(`dances.${danceId}`), beats: getDance(danceId).beatsPerBar }) : t('bpm.tap.noDance')}
      </p>
      <div className="flex min-h-11 max-w-xl items-center justify-between gap-3">
        <p role="status" className="text-sm text-muted">
          {taps.length < MIN_TAPS ? t('bpm.tap.more', { count: MIN_TAPS - taps.length }) : t('bpm.tap.count', { count: taps.length })}
        </p>
        <Button variant="plain" className="-mr-4 text-muted" disabled={taps.length === 0} onClick={() => setTaps([])}>
          {t('bpm.tap.reset')}
        </Button>
      </div>
      {beats !== null && (
        <div className="mt-4">
          <TempoResult beats={beats} source="tap">
            <p className="text-sm text-muted">{t('bpm.tap.note')}</p>
          </TempoResult>
        </div>
      )}
    </>
  );
}
