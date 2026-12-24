import type { TempoRequest, TempoResponse } from './tempo.worker';

export interface TempoWorker {
  post(request: TempoRequest, transfer: Transferable[]): void;
  close(): void;
}

export function createTempoWorker(onMessage: (response: TempoResponse) => void, onError: () => void): TempoWorker {
  const worker = new Worker(new URL('./tempo.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<TempoResponse>) => onMessage(data);
  worker.onerror = onError;
  return {
    post: (request, transfer) => worker.postMessage(request, transfer),
    close: () => worker.terminate(),
  };
}
