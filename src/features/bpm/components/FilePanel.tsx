import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_ANALYSIS_SEC } from '@/core/bpm';
import { AUDIO_ACCEPT } from '@/domain/audioFormat';
import { PickTrackSheet } from '@/features/library';
import { Button } from '@/ui/Button';
import { ImportIcon, MusicIcon } from '@/ui/icons';
import { analyzeLooseFile, analyzeTrack, cancelAnalysis, useFileAnalysis } from '../fileAnalysis';
import { ConfidenceNote } from './ConfidenceNote';
import { TempoResult } from './TempoResult';

export function FilePanel() {
  const { t } = useTranslation();
  const { source, phase, outcome, run } = useFileAnalysis();
  const [picking, setPicking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  if (phase === 'running') return <Working title={source?.title ?? ''} />;
  return (
    <>
      {outcome && source && (
        <div className="mb-8">
          <p className="truncate font-medium" data-testid="analyzed-title">
            {source.title}
          </p>
          {outcome.kind === 'estimate' ? (
            <TempoResult key={run} beats={outcome.estimate.bpm} source="analysis" subject={source}>
              <ConfidenceNote estimate={outcome.estimate} />
            </TempoResult>
          ) : (
            <div role="alert" className="mt-3 max-w-md">
              <h2 className="font-display text-2xl leading-tight font-bold">{t('bpm.problems.title')}</h2>
              <p className="mt-1 text-muted">{t(`bpm.problems.${outcome.problem}`, { minutes: MAX_ANALYSIS_SEC / 60, format: outcome.format })}</p>
            </div>
          )}
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant={source ? 'secondary' : 'primary'} icon={<MusicIcon />} onClick={() => setPicking(true)}>
          {t('bpm.file.fromLibrary')}
        </Button>
        <Button variant="secondary" icon={<ImportIcon />} onClick={() => inputRef.current?.click()}>
          {t('bpm.file.fromDevice')}
        </Button>
      </div>
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={AUDIO_ACCEPT}
        data-testid="analyze-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Vaciarlo permite volver a elegir el mismo archivo.
          event.target.value = '';
          if (file) analyzeLooseFile(file);
        }}
      />
      <p className="mt-3 text-sm text-muted">{t('bpm.file.hint')}</p>
      {picking && (
        <PickTrackSheet
          title={t('bpm.file.fromLibrary')}
          onPick={(track) => {
            setPicking(false);
            analyzeTrack(track);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

function Working({ title }: { title: string }) {
  const { t } = useTranslation();
  const progress = useFileAnalysis((state) => state.progress);
  const label = progress ? t('bpm.file.analyzing', { done: progress.done, total: progress.total }) : t('bpm.file.reading');
  return (
    <div className="max-w-md">
      <p className="truncate font-medium">{title}</p>
      <p role="status" className="mt-1 text-muted">
        {label}
      </p>
      <progress aria-label={label} value={progress?.done ?? 0} max={progress?.total ?? 1} className="progress mt-3" />
      <Button variant="secondary" className="mt-5" onClick={cancelAnalysis}>
        {t('common.cancel')}
      </Button>
    </div>
  );
}
