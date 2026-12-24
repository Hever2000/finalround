type AudioSessionType = 'auto' | 'playback' | 'play-and-record';

/** Safari 16.4 en adelante. Chrome no la tiene. */
function current(): { type: string } | undefined {
  return (globalThis.navigator as (Navigator & { audioSession?: { type: string } }) | undefined)?.audioSession;
}

/** Cambia la categoría de audio del sistema y devuelve cómo volver a la anterior. */
export function setAudioSessionType(type: AudioSessionType): () => void {
  const session = current();
  if (!session) return () => undefined;
  const previous = session.type;
  session.type = type;
  return () => {
    session.type = previous;
  };
}
