import { HtmlAudioEngine } from './HtmlAudioEngine';
import { LivePlayback } from './live/LivePlayback';
import { StretchOutput } from './live/StretchOutput';
import type { AudioEngine } from './types';

export { danceArtwork } from './artwork';
export { setAudioSessionType } from './audioSession';
export type * from './types';

let engine: AudioEngine | null = null;

/** Un único elemento para toda la vida de la app. */
export function getAudioEngine(): AudioEngine {
  if (!engine) {
    const element = document.createElement('audio');
    document.body.append(element);
    engine = new HtmlAudioEngine(element, new LivePlayback(element, new StretchOutput()));
  }
  return engine;
}
