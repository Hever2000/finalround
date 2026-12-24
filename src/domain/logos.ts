import type { DanceId } from './dances';

/** Imagen de `public/logos`. `song` es la neutra, para canciones sin baile. */
export type LogoName = DanceId | 'song';

/** Las fotos van en JPEG; las banderas y el dibujo, en PNG. Las genera scripts/crop-images.mjs. */
const PHOTOS: ReadonlySet<LogoName> = new Set<LogoName>(['chaChaCha', 'rumba', 'slowWaltz', 'tango', 'slowFoxtrot', 'quickstep']);

/** Para los controles del sistema, que no aceptan SVG de forma confiable. */
export function logoImage(danceId: DanceId | null): { src: string; type: string } {
  const name = danceId ?? 'song';
  return PHOTOS.has(name) ? { src: `/logos/${name}.jpg`, type: 'image/jpeg' } : { src: `/logos/${name}.png`, type: 'image/png' };
}

/** Para la interfaz. La neutra es un dibujo de scripts/generate-logos.mjs, que tiene además un SVG. */
export function logoUrl(danceId: DanceId | null): string {
  return danceId ? logoImage(danceId).src : '/logos/song.svg';
}
