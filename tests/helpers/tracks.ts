import type { Track } from '@/domain/track';

export function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'track', title: 'Tema', artist: '', album: '', durationSec: 100, mime: 'audio/wav', sizeBytes: 10,
    danceId: null, favorite: false, bpm: null, bpmSource: null, fingerprint: 'f', createdAt: 1, updatedAt: 1,
    ...overrides,
  };
}
