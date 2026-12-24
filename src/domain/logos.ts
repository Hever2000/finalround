import type { DanceId } from './dances';

/** Imagen de `public/logos`. `song` es la neutra, para canciones sin baile. */
export type LogoName = DanceId | 'song';

/** Las fotos van en JPEG; las banderas y los dibujos, en PNG. Las genera scripts/crop-images.mjs. */
const PHOTOS: ReadonlySet<LogoName> = new Set<LogoName>(['rumba', 'slowWaltz', 'tango', 'slowFoxtrot', 'quickstep']);
/** Dibujos de scripts/generate-logos.mjs: tienen además un SVG para la interfaz. */
const DRAWINGS: ReadonlySet<LogoName> = new Set<LogoName>(['chaChaCha', 'song']);

/** Para los controles del sistema, que no aceptan SVG de forma confiable. */
export function logoImage(danceId: DanceId | null): { src: string; type: string } {
  const name = danceId ?? 'song';
  return PHOTOS.has(name) ? { src: `/logos/${name}.jpg`, type: 'image/jpeg' } : { src: `/logos/${name}.png`, type: 'image/png' };
}

/** Para la interfaz. */
export function logoUrl(danceId: DanceId | null): string {
  const name = danceId ?? 'song';
  return DRAWINGS.has(name) ? `/logos/${name}.svg` : logoImage(danceId).src;
}
