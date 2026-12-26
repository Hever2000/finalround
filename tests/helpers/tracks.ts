import { HIGHLIGHTS_VERSION, type HighlightMarks } from '@/domain/highlights';
import type { Track } from '@/domain/track';

export function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'track', title: 'Tema', artist: '', album: '', durationSec: 100, mime: 'audio/wav', sizeBytes: 10,
    danceId: null, favorite: false, bpm: null, bpmSource: null, fingerprint: 'f', createdAt: 1, updatedAt: 1,
    ...overrides,
  };
}

/** Tres Highlights de 4 s, con el 2.º terminando en `secondEndSec`. */
export const marksAround = (secondEndSec: number): HighlightMarks => [
  { startSec: secondEndSec * 0.5 - 4, endSec: secondEndSec * 0.5 },
  { startSec: secondEndSec - 4, endSec: secondEndSec },
  { startSec: secondEndSec * 1.5 - 4, endSec: secondEndSec * 1.5 },
];

export const withMarks = (track: Track, secondEndSec: number): Track => ({
  ...track, highlights: { status: 'found', version: HIGHLIGHTS_VERSION, marks: marksAround(secondEndSec) },
});
