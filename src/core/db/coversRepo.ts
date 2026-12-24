import { db } from './database';

export interface Cover {
  /** Para el reproductor y la pantalla de bloqueo. */
  image: Blob;
  /** Para las listas: decodificar la grande en cada fila las trabaría. */
  thumb: Blob;
}

/** Un segundo intento tras un cierre a mitad de camino; más, no: la imagen podría ser la causa. */
const MAX_TRIES = 2;

type CoversListener = (trackIds: readonly string[]) => void;
const listeners = new Set<CoversListener>();

/** Avisa cuando se guarda la tapa de un tema, que puede ser bastante después de importarlo. */
export function onCoversChanged(listener: CoversListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Temas cuyo archivo todavía no se revisó, o cuya revisión se cortó. Solo lee claves. */
export async function listPendingCovers(): Promise<string[]> {
  const [trackIds, checked, interrupted] = await Promise.all([
    db.tracks.toCollection().primaryKeys(),
    db.covers.toCollection().primaryKeys(),
    db.covers.where('tries').below(MAX_TRIES).primaryKeys(),
  ]);
  const done = new Set(checked);
  for (const id of interrupted) done.delete(id);
  return trackIds.filter((id) => !done.has(id));
}

/** Deja constancia del intento antes de abrir la imagen. */
export async function startCover(trackId: string): Promise<void> {
  await db.transaction('rw', db.covers, async () => {
    const tries = (await db.covers.get(trackId))?.tries ?? 0;
    await db.covers.put({ trackId, image: null, thumb: null, tries: tries + 1 });
  });
}

/** `null` si el archivo no trae tapa: queda anotado para no volver a buscarla. */
export async function saveCover(trackId: string, cover: Cover | null): Promise<void> {
  const saved = await db.transaction('rw', db.tracks, db.covers, async () => {
    // Pudo eliminarse mientras se leía su tapa.
    if ((await db.tracks.where('id').equals(trackId).count()) === 0) {
      await db.covers.delete(trackId);
      return false;
    }
    await db.covers.put({ trackId, image: cover?.image ?? null, thumb: cover?.thumb ?? null });
    return cover !== null;
  });
  if (saved) for (const listener of listeners) listener([trackId]);
}

export async function getCovers(trackIds: readonly string[], size: keyof Cover): Promise<(Blob | null)[]> {
  const rows = await db.covers.bulkGet([...trackIds]);
  return rows.map((row) => row?.[size] ?? null);
}
