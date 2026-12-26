import type { TempoRange } from '@/domain/tempo';
import type { TempoEstimate } from '@/domain/tempoEstimate';
import { ANALYSIS_RATE, decodeMono } from '../audio/decodeMono';
import { detectFormat, probeDuration } from '../import';
import { MIN_ANALYSIS_SEC } from './detect';
import { createTempoWorker } from './tempoWorker';

export type FileProblem = 'unsupported' | 'corrupt' | 'short' | 'long' | 'unclear' | 'failed';

export type FileOutcome = { kind: 'estimate'; estimate: TempoEstimate } | { kind: 'problem'; problem: FileProblem };

/** `null` mientras decodifica: el navegador no informa ese avance. */
export type FileProgress = { done: number; total: number } | null;

/** Un audio más largo ocuparía demasiada memoria al decodificarlo en un teléfono. */
export const MAX_ANALYSIS_SEC = 15 * 60;

function analyzeInWorker(
  samples: Float32Array<ArrayBuffer>,
  range: TempoRange,
  signal: AbortSignal,
  onProgress: (progress: FileProgress) => void,
): Promise<TempoEstimate | null> {
  return new Promise((resolve, reject) => {
    const settle = (action: () => void) => {
      worker.close();
      signal.removeEventListener('abort', cancel);
      action();
    };
    const cancel = () => settle(() => reject(signal.reason));
    const worker = createTempoWorker(
      (response) => {
        if (response.type === 'progress') onProgress({ done: response.done, total: response.total });
        else if (response.type === 'result') settle(() => resolve(response.estimate));
      },
      () => settle(() => reject(new Error('worker'))),
    );
    signal.addEventListener('abort', cancel);
    worker.post({ type: 'file', samples, sampleRate: ANALYSIS_RATE, range }, [samples.buffer]);
  });
}

const problem = (kind: FileProblem): FileOutcome => ({ kind: 'problem', problem: kind });

/** Rechaza solo si se cancela con `signal`; cualquier otro problema es un resultado. */
export async function analyzeFile(
  blob: Blob,
  range: TempoRange,
  signal: AbortSignal,
  onProgress: (progress: FileProgress) => void,
): Promise<FileOutcome> {
  onProgress(null);
  try {
    if (!(await detectFormat(blob))) return problem('unsupported');
    const durationSec = await probeDuration(blob);
    signal.throwIfAborted();
    if (durationSec === null) return problem('corrupt');
    if (durationSec < MIN_ANALYSIS_SEC) return problem('short');
    if (durationSec > MAX_ANALYSIS_SEC) return problem('long');
    let samples: Float32Array<ArrayBuffer>;
    try {
      samples = await decodeMono(blob, signal);
    } catch {
      signal.throwIfAborted();
      return problem('corrupt');
    }
    signal.throwIfAborted();
    const estimate = await analyzeInWorker(samples, range, signal, onProgress);
    return estimate ? { kind: 'estimate', estimate } : problem('unclear');
  } catch {
    signal.throwIfAborted();
    return problem('failed');
  }
}
