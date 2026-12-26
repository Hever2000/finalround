import type { HighlightMarks } from '@/domain/highlights';
import { detectHighlights } from './detect';

export interface HighlightsRequest {
  samples: Float32Array<ArrayBuffer>;
  sampleRate: number;
}

export type HighlightsResponse = HighlightMarks | null;

self.addEventListener('message', ({ data }: MessageEvent<HighlightsRequest>) => {
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- en un worker no hay ventana de destino
  self.postMessage(detectHighlights(data.samples, data.sampleRate) satisfies HighlightsResponse);
});
