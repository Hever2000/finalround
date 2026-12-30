import { AUDIO_FORMATS, type AudioFormat } from '@/domain/audioFormat';
import type { TempoRange } from '@/domain/tempo';
import type { TempoEstimate } from '@/domain/tempoEstimate';
import { ANALYSIS_RATE, decodeMono } from '../audio/decodeMono';
import { detectFormat, openProblem, probeDuration, readTags, type OpenProblem } from '../import';
import { MIN_ANALYSIS_SEC } from './detect';
import { createTempoWorker } from './tempoWorker';

export type FileProblem = 'unsupported' | 'video' | OpenProblem | 'noDuration' | 'short' | 'long' | 'unclear' | 'failed';

export type FileOutcome = { kind: 'estimate'; estimate: TempoEstimate } | { kind: 'problem'; problem: FileProblem; /** Nombre del formato que no se pudo abrir. */ format?: string };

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
const cannotOpen = (format: AudioFormat): FileOutcome => ({ kind: 'problem', problem: openProblem(format), format: AUDIO_FORMATS[format].name });

/** Rechaza solo si se cancela con `signal`; cualquier otro problema es un resultado. */
export async function analyzeFile(
  blob: Blob,
  range: TempoRange,
  signal: AbortSignal,
  onProgress: (progress: FileProgress) => void,
): Promise<FileOutcome> {
  onProgress(null);
  try {
    const format = await detectFormat(blob);
    if (!format) return problem('unsupported');
    // Las etiquetas dicen si es un video, y para leerlas hace falta el tipo que un archivo suelto puede no traer.
    if ((await readTags(blob.slice(0, blob.size, AUDIO_FORMATS[format].mime))).video) return problem('video');
    const durationSec = await probeDuration(blob);
    signal.throwIfAborted();
    if (durationSec === null) return cannotOpen(format);
    if (durationSec === Infinity) return problem('noDuration');
    if (durationSec < MIN_ANALYSIS_SEC) return problem('short');
    if (durationSec > MAX_ANALYSIS_SEC) return problem('long');
    let samples: Float32Array<ArrayBuffer>;
    try {
      samples = await decodeMono(blob, signal);
    } catch {
      signal.throwIfAborted();
      return cannotOpen(format);
    }
    signal.throwIfAborted();
    const estimate = await analyzeInWorker(samples, range, signal, onProgress);
    return estimate ? { kind: 'estimate', estimate } : problem('unclear');
  } catch {
    signal.throwIfAborted();
    return problem('failed');
  }
}
