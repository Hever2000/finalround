import type { DanceId } from './dances';
import type { FolderOrigin } from './folder';
import type { Timeline } from './timeline';

/** Una canción, para contar cuánto y cuántas veces sonó. */
export interface HeardSong {
  trackId: string;
  title: string;
  /** Baile al que suma. `null`: solo cuenta para el total. */
  danceId: DanceId | null;
  /** Carpeta propia a la que también suma. */
  folder?: FolderOrigin;
}

export interface SoundSegment {
  /** `null`: un descanso, que no es práctica. */
  song: HeardSong | null;
  startSec: number;
  endSec: number;
}

/** Qué música hay en un archivo de audio. Lo lleva la fuente: quien mide no conoce reproductores. */
export interface SoundContent {
  segments: readonly SoundSegment[];
  /** Es una final completa. */
  isFinal: boolean;
}

export function songContent({ trackId, title, danceId, folder }: HeardSong, durationSec: number): SoundContent {
  return { segments: [{ song: { trackId, title, danceId, ...(folder && { folder }) }, startSec: 0, endSec: durationSec }], isFinal: false };
}

export function finalContent(songs: readonly HeardSong[], { segments, sampleRate }: Timeline): SoundContent {
  return {
    isFinal: true,
    segments: segments.map(({ kind, dance, startFrame, endFrame }) => {
      const song = kind === 'dance' ? songs[dance] : undefined;
      return {
        song: song ? { trackId: song.trackId, title: song.title, danceId: song.danceId } : null,
        startSec: startFrame / sampleRate,
        endSec: endFrame / sampleRate,
      };
    }),
  };
}
