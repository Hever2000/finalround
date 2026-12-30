import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DanceId } from '@/domain/dances';
import { MANUAL_BPM_LIMITS, interpretFor, parseDanceBpm, toDanceBpm } from '@/domain/tempo';
import { PickTrackSheet } from '@/features/library';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/Field';
import { Sheet } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { useBpmStore } from '../bpmStore';
import { addToLibrary, type AnalysisSource } from '../fileAnalysis';
import { saveTempo, type SavedTempo, type Tempo } from '../saveTempo';
import { RegulationCards } from './RegulationCards';

interface TempoResultProps {
  /** Pulsos por minuto, tal como se midieron. */
  beats: number;
  source: 'analysis' | 'tap';
  /** De qué canción es la medición, si se sabe. */
  subject?: AnalysisSource;
  /** Todavía midiendo: el valor puede cambiar, así que no se ofrece guardarlo. */
  live?: boolean;
  /** Aclaraciones propias de cada forma de medir. */
  children: ReactNode;
}

export function TempoResult({ beats, source, subject, live = false, children }: TempoResultProps) {
  const { t } = useTranslation();
  const danceId = useBpmStore((state) => state.danceId);
  const [manual, setManual] = useState<number | null>(null);
  const [correcting, setCorrecting] = useState(false);

  // Sin baile no se sabe en qué octava leer un análisis. Los toques, en cambio, ya marcan el pulso.
  if (source === 'analysis' && !danceId) return <p className="text-muted">{t('bpm.result.needsDance')}</p>;

  const measured = source === 'analysis' && danceId ? interpretFor(beats, danceId) : beats;
  const shown = manual ?? toDanceBpm(measured, danceId);
  const tempo: Tempo = manual === null ? { source, beats: measured } : { source: 'manual', danceBpm: manual };

  return (
    <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
      <section aria-label={t('bpm.result.title')}>
        <p className="flex items-baseline gap-2.5" data-testid="bpm-value">
          <span className="tabular font-display text-8xl leading-none font-extrabold">
            {manual === null && <span aria-label={t('bpm.result.about')}>≈</span>}
            {shown}
          </span>{' '}
          <span className="font-display text-3xl font-bold">BPM</span>
        </p>
        {manual === null ? <div className="mt-3">{children}</div> : <p className="mt-3 text-sm text-muted">{t('bpm.result.manual')}</p>}
        {!live && (
          <>
            <div className="mt-4 flex max-w-xl flex-wrap gap-2">
              <SaveButtons tempo={tempo} danceId={danceId} subject={subject} />
              <Button variant="secondary" onClick={() => setCorrecting(true)}>
                {t('bpm.result.correct')}
              </Button>
            </div>
            {danceId && subject?.kind === 'track' && !subject.hasDance && (
              <p className="mt-2 text-sm text-muted">{t('bpm.result.assignsDance', { dance: t(`dances.${danceId}`) })}</p>
            )}
          </>
        )}
      </section>
      <RegulationCards bpm={shown} danceId={danceId} />
      {correcting && (
        <CorrectionSheet
          initial={shown}
          onSubmit={(value) => {
            setManual(value);
            setCorrecting(false);
          }}
          onClose={() => setCorrecting(false)}
        />
      )}
    </div>
  );
}

interface SaveButtonsProps {
  tempo: Tempo;
  danceId: DanceId | null;
  subject?: AnalysisSource;
}

function SaveButtons({ tempo, danceId, subject }: SaveButtonsProps) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  const announce = (title: string, { danceBpm, assignedDance }: SavedTempo) => {
    const values = { title, tempo: t('units.bpm', { value: danceBpm }) };
    showToast(assignedDance ? t('bpm.result.savedWithDance', { ...values, dance: t(`dances.${assignedDance}`) }) : t('bpm.result.saved', values));
  };

  const saveTo = async (trackId: string, title: string) => {
    try {
      announce(title, await saveTempo(trackId, danceId, tempo));
    } catch {
      showToast(t('track.saveFailed'));
    }
  };

  const addFile = async (loose: Extract<AnalysisSource, { kind: 'file' }>) => {
    setBusy(true);
    try {
      const result = await addToLibrary(loose, danceId, tempo);
      if ('failure' in result) showToast(t(`import.reasons.${result.failure}`, { format: result.format }));
      else if (result.added) showToast(t('bpm.result.added', { title: loose.title }));
      else announce(loose.title, result.saved);
    } catch {
      showToast(t('track.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  if (subject?.kind === 'track') return <Button onClick={() => void saveTo(subject.trackId, subject.title)}>{t('bpm.result.save')}</Button>;
  if (subject) {
    return (
      <Button disabled={busy} onClick={() => void addFile(subject)}>
        {t('bpm.result.addToLibrary')}
      </Button>
    );
  }
  return (
    <>
      <Button onClick={() => setPicking(true)}>{t('bpm.result.saveToSong')}</Button>
      {picking && (
        <PickTrackSheet
          title={t('bpm.result.saveToSong')}
          onPick={(track) => {
            setPicking(false);
            void saveTo(track.id, track.title);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

interface CorrectionSheetProps {
  initial: number;
  onSubmit: (danceBpm: number) => void;
  onClose: () => void;
}

function CorrectionSheet({ initial, onSubmit, onClose }: CorrectionSheetProps) {
  const { t } = useTranslation();
  const formId = useId();
  const [text, setText] = useState(String(initial));
  const value = parseDanceBpm(text);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (value !== null) onSubmit(value);
  };
  return (
    <Sheet
      title={t('bpm.result.correct')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} disabled={value === null}>
            {t('bpm.result.useValue')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit}>
        <TextField label="BPM" inputMode="numeric" value={text} onChange={(event) => setText(event.target.value)} />
        <p className="mt-2 text-sm text-muted">{t('bpm.result.limits', { ...MANUAL_BPM_LIMITS })}</p>
      </form>
    </Sheet>
  );
}
