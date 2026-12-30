export type AudioFormat = 'mp3' | 'wav' | 'm4a' | 'aac' | 'flac' | 'ogg' | 'webm';

interface FormatInfo {
  /** Como lo conoce la gente. */
  name: string;
  /**
   * Con el que se guarda. Siempre `audio/`, también en un MP4 o un WebM: la copia de
   * seguridad no acepta otro. Opus va como OGG, porque Chrome no reconoce `audio/opus`.
   */
  mime: string;
  extension: string;
}

export const AUDIO_FORMATS: Record<AudioFormat, FormatInfo> = {
  mp3: { name: 'MP3', mime: 'audio/mpeg', extension: 'mp3' },
  wav: { name: 'WAV', mime: 'audio/wav', extension: 'wav' },
  m4a: { name: 'M4A', mime: 'audio/mp4', extension: 'm4a' },
  aac: { name: 'AAC', mime: 'audio/aac', extension: 'aac' },
  flac: { name: 'FLAC', mime: 'audio/flac', extension: 'flac' },
  ogg: { name: 'OGG', mime: 'audio/ogg', extension: 'ogg' },
  webm: { name: 'WebM', mime: 'audio/webm', extension: 'webm' },
};

/** `null` si lo guardó una versión de la app que conoce más formatos. */
export const formatOfMime = (mime: string): AudioFormat | null =>
  (Object.keys(AUDIO_FORMATS) as AudioFormat[]).find((format) => AUDIO_FORMATS[format].mime === mime) ?? null;

/** Los abre cualquier navegador: si uno falla, el problema es el archivo. */
export const isUniversal = (format: AudioFormat): boolean => format === 'mp3' || format === 'wav';

/**
 * Para el selector de archivos: solo decide qué se ofrece. Lleva extensiones y tipos
 * porque cada sistema filtra por una cosa o la otra, y los de video porque muchos
 * teléfonos llaman así a un MP4 o un WebM que solo tiene sonido.
 */
export const AUDIO_ACCEPT = [
  'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/wave',
  'audio/flac', 'audio/ogg', 'audio/opus', 'audio/webm', 'video/mp4', 'video/webm',
  '.mp3', '.m4a', '.mp4', '.aac', '.wav', '.flac', '.ogg', '.oga', '.opus', '.webm',
].join(',');
