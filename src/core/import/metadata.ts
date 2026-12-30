import { AUDIO_FORMATS, isUniversal, type AudioFormat } from '@/domain/audioFormat';

const LOAD_TIMEOUT_MS = 20_000;

/** Imágenes que un M4A con capítulos lleva en una pista declarada como video. */
const PICTURE_CODECS = new Set(['jpeg', 'png ', 'mjpa', 'mjpb', 'gif ', 'tiff']);

export interface AudioTags {
  title: string;
  artist: string;
  album: string;
  /** Tiene imagen en movimiento, no solo una tapa. */
  video: boolean;
}

/** Por qué no se pudo abrir un audio de un formato conocido. */
export type OpenProblem =
  | 'corrupt'
  /** El navegador dice que no admite el formato. */
  | 'notInBrowser'
  /** Admite el formato, pero no este archivo: está dañado, o usa una variante que no conoce (ALAC en un M4A). */
  | 'variant';

/** Solo una respuesta vacía es un «no» seguro: «maybe» no asegura nada sobre un archivo puntual. */
export const canPlay = (format: AudioFormat): boolean => new Audio().canPlayType(AUDIO_FORMATS[format].mime) !== '';

export function openProblem(format: AudioFormat, playable = canPlay): OpenProblem {
  if (isUniversal(format)) return 'corrupt';
  return playable(format) ? 'variant' : 'notInBrowser';
}

/**
 * Duración según el propio navegador, o `null` si no puede abrir el archivo.
 * `Infinity` si lo abre pero el archivo no dice cuánto dura: pasa con algunas grabaciones WebM.
 */
export function probeDuration(blob: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const url = URL.createObjectURL(blob);
    const finish = (duration: number | null) => {
      clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    const timer = setTimeout(() => finish(null), LOAD_TIMEOUT_MS);
    audio.onloadedmetadata = () => {
      finish(audio.duration > 0 ? audio.duration : null);
    };
    audio.onerror = () => finish(null);
    audio.preload = 'metadata';
    audio.src = url;
    audio.load();
  });
}

/** Etiquetas del archivo, y si es un video. Unas etiquetas rotas no impiden importar el audio. */
export async function readTags(blob: Blob): Promise<AudioTags> {
  try {
    const { parseBlob, TrackType } = await import('music-metadata');
    const { common, format } = await parseBlob(blob, { duration: false, skipCovers: true });
    return {
      title: common.title?.trim() ?? '',
      artist: common.artist?.trim() ?? '',
      album: common.album?.trim() ?? '',
      // `format.hasVideo` no alcanza: también vale para las imágenes de los capítulos.
      video: format.trackInfo.some(({ type, codecId }) => type === TrackType.video && !PICTURE_CODECS.has(codecId ?? '')),
    };
  } catch {
    return { title: '', artist: '', album: '', video: false };
  }
}
