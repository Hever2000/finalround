import type { DanceId } from '@/domain/dances';
import { HIGHLIGHTS_VERSION, needsAnalysis, type HighlightMarks } from '@/domain/highlights';
import { db } from './database';

const PASO_DOBLE: DanceId = 'pasoDoble';

/** Canciones de Paso Doble sin analizar, o analizadas con un detector anterior. */
export const listPendingHighlights = (): Promise<string[]> =>
  db.tracks.where('danceId').equals(PASO_DOBLE).filter(({ highlights }) => needsAnalysis(highlights)).primaryKeys();

/** Deja constancia del intento antes de decodificar, que en un teléfono puede cerrar la app. */
export async function startHighlights(trackId: string): Promise<void> {
  await db.tracks.where('id').equals(trackId).modify((track) => {
    const { highlights } = track;
    const tries = highlights?.status === 'started' && highlights.version === HIGHLIGHTS_VERSION ? highlights.tries : 0;
    track.highlights = { status: 'started', version: HIGHLIGHTS_VERSION, tries: tries + 1 };
  });
}

/** `null`: no se reconocen, y queda anotado para no volver a buscarlos. Si la canción ya no está, no hace nada. */
export async function saveHighlights(trackId: string, marks: HighlightMarks | null): Promise<void> {
  const version = HIGHLIGHTS_VERSION;
  await db.tracks.update(trackId, { highlights: marks ? { status: 'found', version, marks } : { status: 'unclear', version } });
}
