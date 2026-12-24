import { BUILTIN_SOUNDS, type BuiltinSoundId } from '@/domain/restSound';

/** El service worker lo deja guardado: también está sin conexión. */
export async function getBuiltinSound(id: BuiltinSoundId): Promise<Blob | null> {
  const sound = BUILTIN_SOUNDS.find((candidate) => candidate.id === id);
  if (!sound) return null;
  const response = await fetch(sound.url);
  return response.ok ? response.blob() : null;
}
