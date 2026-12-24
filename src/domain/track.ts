import type { DanceId } from './dances';

export type BpmSource = 'analysis' | 'manual' | 'tap' | 'tag';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  mime: string;
  sizeBytes: number;
  /** Único dato que decide a qué baile pertenece. `null`: sin baile asignado. */
  danceId: DanceId | null;
  favorite: boolean;
  /** Pulsos por minuto, tal como se midieron. Para mostrarlo: `toDanceBpm`. */
  bpm: number | null;
  bpmSource: BpmSource | null;
  /** Huella del contenido, para detectar duplicados. */
  fingerprint: string;
  createdAt: number;
  updatedAt: number;
}

export type TrackEdit = Partial<Pick<Track, 'title' | 'artist' | 'album' | 'danceId'>>;
