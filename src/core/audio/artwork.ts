import type { DanceId } from '@/domain/dances';
import type { ArtworkImage } from './types';

/** El logo del baile en PNG: los controles del sistema no aceptan SVG de forma confiable. */
export const danceArtwork = (danceId: DanceId | null): ArtworkImage => ({
  src: `/logos/${danceId ?? 'song'}.png`,
  sizes: '512x512',
  type: 'image/png',
});
