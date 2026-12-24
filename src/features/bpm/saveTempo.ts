import { getTrack, setTrackBpm, updateTrack } from '@/core/db';
import type { DanceId } from '@/domain/dances';
import { interpretFor, toBeats, toDanceBpm } from '@/domain/tempo';

export type Tempo =
  /** Medido, en pulsos por minuto. */
  | { source: 'analysis' | 'tap'; beats: number }
  /** Escrito por la persona, en BPM de baile. */
  | { source: 'manual'; danceBpm: number };

export interface SavedTempo {
  /** El número que va a mostrar la biblioteca. */
  danceBpm: number;
  /** El baile que recibió una canción que no tenía ninguno. */
  assignedDance: DanceId | null;
}

/**
 * Guarda el tempo en pulsos, para el baile que tiene la canción. Si no tiene
 * ninguno, recibe el que se usó para medir: sin eso la biblioteca dividiría por
 * cuatro y mostraría otro número.
 */
export async function saveTempo(trackId: string, danceId: DanceId | null, tempo: Tempo): Promise<SavedTempo> {
  const track = await getTrack(trackId);
  if (!track) throw new Error('missing track');
  const assignedDance = track.danceId ? null : danceId;
  const dance = track.danceId ?? danceId;
  let beats: number;
  if (tempo.source === 'manual') beats = toBeats(tempo.danceBpm, dance);
  else beats = tempo.source === 'analysis' && dance ? interpretFor(tempo.beats, dance) : tempo.beats;
  if (assignedDance) await updateTrack(trackId, { danceId: assignedDance });
  await setTrackBpm(trackId, beats, tempo.source);
  return { danceBpm: toDanceBpm(beats, dance), assignedDance };
}
