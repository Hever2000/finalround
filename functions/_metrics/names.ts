/**
 * Los totales que se guardan. La app tiene la misma lista en `src/core/usage`
 * (lo comprueba una prueba): al publicar, esta carpeta va sola.
 */

/** Segundos de música que sonó, según de dónde. */
export const SECONDS = ['heard.library', 'heard.simulation', 'heard.routine'] as const;

export const COUNTS = [
  'opens', 'music', 'final', 'routine', 'routineDone', 'speed',
  'import', 'organize', 'favorite', 'folder', 'playlist', 'home',
  'bpmFile', 'bpmMic', 'bpmTap', 'routineSaved', 'finalSaved', 'backup', 'restore', 'profile',
] as const;

export type SecondsName = (typeof SECONDS)[number];
export type CountName = (typeof COUNTS)[number];
