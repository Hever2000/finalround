import type { HighlightMarks } from '@/domain/highlights';
import { getAudioEngine } from '../audio';
import { ANALYSIS_RATE, decodeMono } from '../audio/decodeMono';
import { getAudioBlob, getTrack, listPendingHighlights, saveHighlights, startHighlights } from '../db';
import { PendingScanner } from '../PendingScanner';
import { detectInWorker } from './detectInWorker';
import { HighlightFinder } from './HighlightFinder';

const PAUSE_MS = 60;

const finder = new HighlightFinder({
  getTrack,
  getAudio: getAudioBlob,
  start: startHighlights,
  save: saveHighlights,
  decode: (audio) => decodeMono(audio),
  detect: (samples) => detectInWorker(samples, ANALYSIS_RATE),
});

/** Los de una canción, analizándola si hace falta. `null`: no se reconocen con certeza. */
export const findHighlights = (trackId: string): Promise<HighlightMarks | null> => finder.find(trackId);

/** Una final o una rutina decodifican lo suyo, y dos canciones a la vez pueden cerrar la app en iOS. */
function whenIdle(): Promise<void> {
  const engine = getAudioEngine();
  const idle = () => engine.activeOwner !== 'simulation' && engine.activeOwner !== 'routine';
  return new Promise((resolve) => {
    if (idle()) {
      resolve();
      return;
    }
    const stop = engine.onOwnerChange(() => {
      if (!idle()) return;
      stop();
      resolve();
    });
  });
}

const scanner = new PendingScanner({
  listPending: listPendingHighlights,
  // Una canción que falla no deja a las demás sin analizar.
  check: (trackId) => finder.find(trackId).then(() => undefined, () => undefined),
  pause: async () => {
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    await whenIdle();
  },
});

/** Analiza en segundo plano los Paso Doble que falten. Un fallo del almacenamiento lo corta; sigue al reabrir. */
export function scanHighlights(): void {
  void scanner.scan().catch(() => undefined);
}
