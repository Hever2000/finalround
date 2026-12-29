import { getAudioEngine } from '@/core/audio';
import { saveWorkout } from '@/core/db';
import { createId } from '@/core/id';
import { countListening } from '@/core/usage';
import { PracticeRecorder } from './PracticeRecorder';

export { PracticeRecorder, type RecordingSummary } from './PracticeRecorder';

/** El único que escribe el historial. Se conecta al motor al importarse, antes de que nada suene. */
export const practice = new PracticeRecorder({ engine: getAudioEngine(), save: saveWorkout, createId, now: Date.now, onHeard: countListening });
