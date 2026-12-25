import { isIos } from '../pwa/platform';

/**
 * En iPhone, la app instalada no tiene descargas: el panel de compartir ofrece
 * «Guardar en Archivos». Chrome no comparte ZIP, y ahí alcanza con descargar.
 */
const savesByShare = (file: File): boolean => isIos() && navigator.canShare?.({ files: [file] }) === true;

/** Hay que llamarla en un toque. `false`: la persona cerró el panel sin guardar. */
export async function saveBackup(file: File): Promise<boolean> {
  if (savesByShare(file)) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false;
      throw error;
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  // La descarga puede empezar después: revocar enseguida la cortaría.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
