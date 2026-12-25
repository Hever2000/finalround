import { isIos } from '../pwa/platform';

/**
 * En iPhone, la app instalada no tiene descargas: el panel de compartir ofrece
 * «Guardar en Archivos». Chrome no comparte ZIP, y ahí alcanza con descargar.
 */
const savesByShare = (file: File): boolean => isIos() && navigator.canShare?.({ files: [file] }) === true;

/**
 * WebKit lee entero en memoria, y copia, cada archivo que se comparte
 * (WebCore/page/ShareDataReader.cpp). Con una copia de 600 MB, el panel no se
 * abría en un iPhone. `undefined`: donde se descarga, alcanza el máximo de un ZIP.
 */
export const partBytes = (): number | undefined => (isIos() ? 100_000_000 : undefined);

/** Hay que llamarla en un toque. `false`: no se guardó, porque se cerró el panel o ya se estaba abriendo. */
export async function saveBackup(file: File): Promise<boolean> {
  if (savesByShare(file)) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'InvalidStateError')) return false;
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
