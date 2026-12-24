import type { TempoRange } from '@/domain/tempo';
import type { LiveTempo, TempoEstimate } from '@/domain/tempoEstimate';
import { estimateTempo } from './detect';
import { LiveAnalyzer } from './live';

export type TempoRequest =
  | { type: 'file'; samples: Float32Array<ArrayBuffer>; sampleRate: number; range: TempoRange }
  /** El audio llega por `port`, directo desde el worklet: no pasa por el hilo principal. */
  | { type: 'live'; port: MessagePort; sampleRate: number; range: TempoRange };

export type TempoResponse =
  | { type: 'progress'; done: number; total: number }
  | { type: 'result'; estimate: TempoEstimate | null }
  | { type: 'live'; tempo: LiveTempo };

// oxlint-disable-next-line unicorn/require-post-message-target-origin -- en un worker no hay ventana de destino
const reply = (response: TempoResponse) => self.postMessage(response);
/** Un rechazo dentro del worker no llega solo a `onerror` de quien lo creó. */
const rethrow = (error: unknown) => setTimeout(() => { throw error; });

self.addEventListener('message', ({ data }: MessageEvent<TempoRequest>) => {
  if (data.type === 'file') {
    estimateTempo(data.samples, data.sampleRate, data.range, (done, total) => reply({ type: 'progress', done, total }))
      .then((estimate) => reply({ type: 'result', estimate }))
      .catch(rethrow);
    return;
  }
  const analyzer = new LiveAnalyzer(data.sampleRate, data.range);
  data.port.onmessage = ({ data: chunk }: MessageEvent<Float32Array>) => {
    analyzer
      .push(chunk)
      .then((tempo) => tempo && reply({ type: 'live', tempo }))
      .catch(rethrow);
  };
});
