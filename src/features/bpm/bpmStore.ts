import { create } from 'zustand';
import type { DanceId } from '@/domain/dances';

export const MODES = ['file', 'microphone', 'tap'] as const;
export type Mode = (typeof MODES)[number];

interface BpmState {
  mode: Mode;
  /** Lo elige la persona o viene de la canción: nunca se deduce del audio. */
  danceId: DanceId | null;
  /** Vino de una canción: no vale para la siguiente, que puede ser de otro baile. */
  fromSong: boolean;
}

export const useBpmStore = create<BpmState>(() => ({ mode: 'file', danceId: null, fromSong: false }));
