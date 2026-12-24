import { useTranslation } from 'react-i18next';
import { formatTime } from '@/domain/format';
import { Button } from '@/ui/Button';
import { AlertIcon, MicrophoneIcon, StopIcon } from '@/ui/icons';
import { useBpmStore } from '../bpmStore';
import { useMicrophone } from '../useMicrophone';
import { ConfidenceNote } from './ConfidenceNote';
import { TempoResult } from './TempoResult';

export function MicrophonePanel() {
  const { t } = useTranslation();
  const danceId = useBpmStore((current) => current.danceId);
  const { state, start, stop } = useMicrophone();
  const { phase, estimate, failure, interruption } = state;
  const notice = failure ? t(`bpm.microphone.failures.${failure}`) : interruption && t(`bpm.microphone.interrupted.${interruption}`);

  return (
    <>
      {notice && (
        <div role="alert" className="mb-5 flex max-w-xl items-center gap-3 rounded-md bg-raised p-3 text-sm">
          <AlertIcon className={`size-5 shrink-0 ${failure ? 'text-danger' : 'text-muted'}`} />
          <p>{notice}</p>
        </div>
      )}
      {phase === 'listening' && <Listening status={t(`bpm.microphone.status.${state.status}`)} level={state.level} elapsed={state.elapsed} />}
      {phase === 'asking' && (
        <p role="status" className="mb-4 text-muted">
          {t('bpm.microphone.asking')}
        </p>
      )}
      {phase === 'idle' ? (
        <>
          {!estimate && <p className="mb-4 max-w-prose text-muted">{t('bpm.microphone.explanation')}</p>}
          <Button
            variant={estimate ? 'secondary' : 'primary'}
            icon={<MicrophoneIcon />}
            disabled={!danceId}
            onClick={() => danceId && start(danceId)}
            className="w-full sm:w-auto"
          >
            {t(estimate ? 'bpm.microphone.again' : 'bpm.microphone.start')}
          </Button>
          {!danceId && <p className="mt-2 text-sm">{t('bpm.microphone.needsDance')}</p>}
        </>
      ) : (
        <Button variant={phase === 'asking' ? 'secondary' : 'primary'} icon={<StopIcon />} onClick={stop} className="w-full sm:w-auto">
          {t(phase === 'asking' ? 'common.cancel' : 'bpm.microphone.stop')}
        </Button>
      )}
      {estimate && (
        <div className="mt-6">
          <TempoResult key={state.run} beats={estimate.bpm} source="analysis" live={phase === 'listening'}>
            <ConfidenceNote estimate={estimate} live />
          </TempoResult>
        </div>
      )}
    </>
  );
}

/** De -60 dB a 0 dB: la escala lineal casi no se movería con música normal. */
const toMeter = (level: number) => Math.round(Math.max(0, Math.min(100, (20 * Math.log10(Math.max(level, 1e-6)) + 60) / 0.6)));

function Listening({ status, level, elapsed }: { status: string; level: number; elapsed: number }) {
  const { t } = useTranslation();
  const meter = toMeter(level);
  return (
    <div className="mb-5 max-w-xl">
      <div className="flex items-baseline justify-between gap-3">
        <p role="status" className="font-medium">
          {status}
        </p>
        <p className="tabular text-sm text-muted" data-testid="elapsed">
          <span className="sr-only">{t('bpm.microphone.elapsed')} </span>
          {formatTime(elapsed)}
        </p>
      </div>
      <div
        role="meter"
        aria-label={t('bpm.microphone.level')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={meter}
        className="mt-3 h-2 overflow-hidden rounded-full bg-line"
      >
        <span className="block h-full origin-left bg-text transition-transform duration-100" style={{ transform: `scaleX(${meter / 100})` }} />
      </div>
      <p className="mt-1.5 text-sm text-muted">{t(meter < 15 ? 'bpm.microphone.tooQuiet' : 'bpm.microphone.level')}</p>
    </div>
  );
}
