import { toPcm16, type PcmRequest } from './pcm';

self.addEventListener('message', ({ data }: MessageEvent<PcmRequest>) => {
  const pcm = toPcm16(data);
  self.postMessage(pcm, { transfer: [pcm] });
});
