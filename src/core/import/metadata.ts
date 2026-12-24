const LOAD_TIMEOUT_MS = 20_000;

export interface AudioTags {
  title: string;
  artist: string;
  album: string;
}

/** Duración según el propio navegador, o `null` si no puede abrir el archivo. */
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
      finish(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null);
    };
    audio.onerror = () => finish(null);
    audio.preload = 'metadata';
    audio.src = url;
    audio.load();
  });
}

/** Etiquetas del archivo. Unas etiquetas rotas no impiden importar el audio. */
export async function readTags(blob: Blob): Promise<AudioTags> {
  try {
    const { parseBlob } = await import('music-metadata');
    const { common } = await parseBlob(blob, { duration: false, skipCovers: true });
    return {
      title: common.title?.trim() ?? '',
      artist: common.artist?.trim() ?? '',
      album: common.album?.trim() ?? '',
    };
  } catch {
    return { title: '', artist: '', album: '' };
  }
}
