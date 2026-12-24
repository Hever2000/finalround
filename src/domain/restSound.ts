import type { Track } from './track';

/** Sonidos que puede traer la app. Cada uno necesita su texto en `simulator.restSounds`. */
export type BuiltinSoundId = 'applause' | 'waiting';

/**
 * Los que ya tienen archivo; solo esos se ofrecen. Para sumar la música de espera:
 * guardar el archivo, anotar su licencia en public/sounds/LICENSE.txt y agregar
 * `{ id: 'waiting', url: '/sounds/waiting.mp3', gain: 1 }`. `gain` es el volumen, de 0 a 1.
 */
export const BUILTIN_SOUNDS: readonly { id: BuiltinSoundId; url: string; gain: number }[] = [
  // Viene grabado casi al máximo: entero sonaría más fuerte que la música.
  { id: 'applause', url: '/sounds/applause.mp3', gain: 0.5 },
];

/** Lo que suena entre baile y baile. */
export type RestSound = { kind: 'silence' } | { kind: 'builtin'; id: BuiltinSoundId } | { kind: 'track'; trackId: string };

export const SILENCE: RestSound = { kind: 'silence' };

export function isRestTrackMissing({ restSound }: { restSound: RestSound }, tracks: readonly Track[]): boolean {
  return restSound.kind === 'track' && !tracks.some(({ id }) => id === restSound.trackId);
}
