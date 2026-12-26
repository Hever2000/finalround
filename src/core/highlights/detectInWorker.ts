import type { HighlightMarks } from '@/domain/highlights';
import type { HighlightsRequest, HighlightsResponse } from './highlights.worker';

/** Fuera del hilo principal: en un teléfono el cálculo se notaría. Transfiere `samples`. */
export function detectInWorker(samples: Float32Array<ArrayBuffer>, sampleRate: number): Promise<HighlightMarks | null> {
  const worker = new Worker(new URL('./highlights.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<HighlightsResponse>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<HighlightsResponse>) => resolve(data);
    worker.onerror = (event) => reject(new Error(event.message));
    worker.postMessage({ samples, sampleRate } satisfies HighlightsRequest, [samples.buffer]);
  }).finally(() => worker.terminate());
}
