import type { DanceId } from '@/domain/dances';
import { logoImage } from '@/domain/logos';
import type { ArtworkImage } from './types';

/** El logo del baile para los controles del sistema. */
export const danceArtwork = (danceId: DanceId | null): ArtworkImage => ({ ...logoImage(danceId), sizes: '512x512' });
