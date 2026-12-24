import type { PcmRequest } from './pcm';

export interface PcmConverter {
  /** Transfiere los canales: quien llama deja de poder usarlos. De a una por vez. */
  convert(request: PcmRequest): Promise<ArrayBuffer>;
  close(): void;
}

export function createPcmConverter(): PcmConverter {
  const worker = new Worker(new URL('./pcm.worker.ts', import.meta.url), { type: 'module' });
  return {
    convert: (request) =>
      new Promise((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => resolve(data);
        worker.onerror = (event) => reject(new Error(event.message));
        worker.postMessage(
          request,
          request.channels.map((channel) => channel.buffer),
        );
      }),
    close: () => worker.terminate(),
  };
}
