import { shuffled } from './queue';
import type { Random } from './simulation';
import type { Track } from './track';

export interface PlannedSong {
  track: Track;
  playsSec: number;
  /** Termina antes que la canción: hay que grabarle el fade. */
  cut: boolean;
}

/** Menos que esto no alcanza para bailar: se lo saca de las canciones anteriores. */
const MIN_SONG_SEC = 30;
/** Un resto así no se oye como canción: el bloque termina antes. */
const MIN_TAIL_SEC = 1;
const ROUNDING_SEC = 0.05;

export interface SongPlanStart {
  /** Las que van primero; después sigue el reparto de siempre. */
  first?: readonly Track[];
  /** La que suena justo antes: no se repite enseguida. */
  previous?: Track;
}

/**
 * Canciones que llenan el tiempo pedido. Se repiten recién cuando sonaron todas.
 * Con `random` se mezclan; sin él, van en el orden recibido.
 */
export function planSongs(
  tracks: readonly Track[],
  seconds: number,
  random: Random | null,
  { first = [], previous }: SongPlanStart = {},
): PlannedSong[] {
  const songs: PlannedSong[] = [];
  let pending: Track[] = [...first];
  let left = seconds;
  while (tracks.length > 0 && left >= MIN_TAIL_SEC) {
    if (pending.length === 0) pending = random ? dealAgain(tracks, songs.at(-1)?.track ?? previous, random) : [...tracks];
    const track = pending.shift()!;
    const playsSec = Math.min(track.durationSec, left);
    songs.push({ track, playsSec, cut: false });
    left -= playsSec;
  }
  lengthenLast(songs);
  return songs.map((song) => ({ ...song, cut: song.playsSec < song.track.durationSec - ROUNDING_SEC }));
}

/** Otra vuelta, sin que se repita la que acaba de sonar. */
function dealAgain(tracks: readonly Track[], last: Track | undefined, random: Random): Track[] {
  const deck = shuffled(tracks, random);
  if (deck.length > 1 && deck[0]!.id === last?.id) deck.push(deck.shift()!);
  return deck;
}

/** El último pedazo puede quedar muy corto: las anteriores ceden lo que les sobra. */
function lengthenLast(songs: PlannedSong[]): void {
  const last = songs.at(-1);
  if (!last) return;
  let need = Math.min(MIN_SONG_SEC, last.track.durationSec) - last.playsSec;
  for (let index = songs.length - 2; index >= 0 && need > 0; index -= 1) {
    const song = songs[index]!;
    const given = Math.min(need, Math.max(0, song.playsSec - MIN_SONG_SEC));
    song.playsSec -= given;
    last.playsSec += given;
    need -= given;
  }
}
