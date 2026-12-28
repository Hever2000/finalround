import type { Cover } from '../db';

const IMAGE_PX = 512;
const THUMB_PX = 128;
/** Una imagen más pesada no es una tapa razonable, y abrirla puede agotar la memoria del teléfono. */
const MAX_PICTURE_BYTES = 12 * 1024 * 1024;

/** Nombrar lo que se usa deja afuera del precaché el resto de la biblioteca. Falla si no se puede descargar. */
export async function loadTagReader() {
  const { parseBlob, selectCover } = await import('music-metadata');
  return { parseBlob, selectCover };
}

/** Imagen incluida en las etiquetas (ID3 APIC o equivalente), sin abrirla. */
export async function readPicture(audio: Blob): Promise<Blob | null> {
  const { parseBlob, selectCover } = await loadTagReader();
  const { common } = await parseBlob(audio, { duration: false, skipCovers: false });
  const picture = selectCover(common.picture);
  if (!picture || picture.data.length === 0 || picture.data.length > MAX_PICTURE_BYTES) return null;
  return new Blob([new Uint8Array(picture.data)], { type: picture.format });
}

/** Foto elegida por la persona, recortada al centro. Falla si el archivo no es una imagen. */
export async function squareImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    return await drawSquare(bitmap, IMAGE_PX);
  } finally {
    bitmap.close();
  }
}

function drawSquare(bitmap: ImageBitmap, maxPx: number): Promise<Blob> {
  const side = Math.min(bitmap.width, bitmap.height);
  const px = Math.min(side, maxPx);
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  // JPEG no tiene transparencia: sin fondo quedaría negra.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, px, px);
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, px, px);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no image'))), 'image/jpeg', 0.85);
  });
}

/** Tapa reducida. `null` si no hay, o si está dañada: el tema muestra entonces el logo de su baile. */
export async function extractCover(audio: Blob): Promise<Cover | null> {
  try {
    const picture = await readPicture(audio);
    if (!picture) return null;
    const bitmap = await createImageBitmap(picture);
    try {
      return { image: await drawSquare(bitmap, IMAGE_PX), thumb: await drawSquare(bitmap, THUMB_PX) };
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}
