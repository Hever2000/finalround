import type { DanceId } from './dances';

/** Los tres Highlights de un Paso Doble: el remate de cada sección, con su golpe final y el corte que lo sigue. */
export const HIGHLIGHT_NUMBERS = [1, 2, 3] as const;
export type HighlightNumber = (typeof HIGHLIGHT_NUMBERS)[number];

/** El más habitual en una competencia. */
export const DEFAULT_HIGHLIGHT: HighlightNumber = 2;

/** Los demás bailes terminan por duración. */
export const endsAtHighlight = (danceId: DanceId): boolean => danceId === 'pasoDoble';

/** En segundos desde el comienzo de la canción. */
export interface Highlight {
  /** Empieza la frase de remate. */
  startSec: number;
  /** Ya sonó el golpe final, con su resonancia. */
  endSec: number;
}

export type HighlightMarks = readonly [Highlight, Highlight, Highlight];

/** Subirlo al mejorar el detector: las canciones ya analizadas se vuelven a analizar solas. */
export const HIGHLIGHTS_VERSION = 1;

/** Resultado guardado de una canción. Sin él, todavía no se analizó. */
export type TrackHighlights =
  | { status: 'found'; version: number; marks: HighlightMarks }
  /** No hay certeza suficiente: nunca se guardan marcas dudosas. */
  | { status: 'unclear'; version: number }
  /** Empezó y no terminó: `tries` evita repetir para siempre un archivo que cierra la app. */
  | { status: 'started'; version: number; tries: number };

/** Un segundo intento tras un cierre a mitad de camino; más, no: la causa podría ser el archivo. */
const MAX_TRIES = 2;

export function needsAnalysis(highlights: TrackHighlights | undefined): boolean {
  if (!highlights || highlights.version !== HIGHLIGHTS_VERSION) return true;
  return highlights.status === 'started' && highlights.tries < MAX_TRIES;
}

/** Última comprobación antes de guardar o usar: en orden, sin encimarse y dentro de la canción. */
export function areValidMarks(marks: readonly Highlight[], durationSec: number): marks is HighlightMarks {
  return (
    marks.length === HIGHLIGHT_NUMBERS.length &&
    marks.every(
      ({ startSec, endSec }, index) =>
        Number.isFinite(startSec) && Number.isFinite(endSec) &&
        startSec >= (marks[index - 1]?.endSec ?? 0) && endSec > startSec && endSec <= durationSec + 0.5,
    )
  );
}
