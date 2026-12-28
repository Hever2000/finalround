import type { DanceId } from './dances';
import { tracksOfDance } from './library';
import { shuffled } from './queue';
import { isPlayable, isTimed, listedTracks, type RoutineBlock, type RoutinePlan } from './routine';
import { planSimulation, setupSeconds, type Random, type SimulationPlan, type SimulationSong } from './simulation';
import { planSongs, type PlannedSong } from './songPlan';
import { positionAt, type Timeline, type TimelineSegment } from './timeline';
import type { Track } from './track';

/** `danceId` es `null` en una canción de calentamiento sin baile. */
export type RoutineSong = Omit<SimulationSong, 'danceId'> & { danceId: DanceId | null };

interface RunItemBase {
  /** Posición del bloque en la rutina. */
  block: number;
  seconds: number;
}

/** Lo que suena de una sola vez: una canción o una final entera. */
export type RunItem =
  | SongItem
  /** `timeline` llega al preparar la final. */
  | (RunItemBase & { kind: 'final'; plan: SimulationPlan; timeline: Timeline | null });

/** `seconds` es música: a otra velocidad, ocupa más o menos tiempo. */
export type SongItem = RunItemBase & { kind: 'song'; song: RoutineSong; cut: boolean };

export interface RoutineRun {
  blocks: readonly RoutineBlock[];
  items: readonly RunItem[];
  /** Tiempo real de cada bloque. No depende de lo que duren sus canciones. */
  blockSec: readonly number[];
}

const toSong = (track: Track, playsSec: number): RoutineSong => ({
  trackId: track.id,
  danceId: track.danceId,
  title: track.title,
  artist: track.artist,
  durationSec: playsSec,
  playsSec,
});

const toItem = (block: number, { track, playsSec, cut }: PlannedSong): SongItem => ({
  kind: 'song',
  block,
  seconds: playsSec,
  song: toSong(track, playsSec),
  cut,
});

/** Lo que duran los bloques cuando nada los altera: la suma de lo que suena. */
export const secondsPerBlock = (blocks: readonly RoutineBlock[], items: readonly RunItem[]): number[] =>
  blocks.map((_, index) => secondsOf(items.filter(({ block }) => block === index)));

/** Elige las canciones de cada bloque. */
export function planRun({ blocks }: RoutinePlan, tracks: readonly Track[], random: Random = Math.random): RoutineRun {
  const items = blocks.flatMap((block, index): RunItem[] => {
    if (block.kind === 'final') {
      const plan = planSimulation(block.setup, tracks);
      return [{ kind: 'final', block: index, seconds: setupSeconds(block.setup, tracks), plan, timeline: null }];
    }
    const songs = planSongs(songsFor(block, tracks), block.durationSec, isTimed(block) ? random : null);
    return songs.map((song) => toItem(index, song));
  });
  return { blocks, items, blockSec: secondsPerBlock(blocks, items) };
}

/** Las que pueden sonar en un bloque. El calentamiento conserva el orden elegido. */
export function songsFor(block: RoutineBlock | undefined, tracks: readonly Track[]): Track[] {
  if (block?.kind === 'dance') return tracksOfDance(tracks, block.danceId).filter(isPlayable);
  return block && block.kind !== 'final' ? listedTracks(block, tracks) : [];
}

/** Con menos que esto por delante no se empieza otra canción: ese tiempo pasa al ritmo siguiente. */
export const MIN_FILL_SEC = 15;

/** Si el bloque tiene con qué llenar `musicSec` más. */
export const canFill = ({ blocks }: RoutineRun, block: number, musicSec: number, tracks: readonly Track[]): boolean =>
  musicSec >= MIN_FILL_SEC && songsFor(blocks[block], tracks).length > 0;

/**
 * Lo que sigue a la canción actual para llenar `musicSec` de música. Conserva lo
 * que ya estaba elegido y completa con las que menos sonaron en el bloque.
 */
export function planUpcoming(run: RoutineRun, itemIndex: number, musicSec: number, tracks: readonly Track[], random: Random): SongItem[] {
  const block = run.items[itemIndex]!.block;
  if (!canFill(run, block, musicSec, tracks)) return [];
  const pool = songsFor(run.blocks[block], tracks);
  const byId = new Map(pool.map((track) => [track.id, track]));
  const inBlock = run.items.flatMap((item, index) => (item.kind === 'song' && item.block === block ? [{ item, index }] : []));
  const upcoming = inBlock.filter(({ index }) => index > itemIndex);
  const kept = upcoming.flatMap(({ item }) => byId.get(item.song.trackId) ?? []);
  const plays = (track: Track) => inBlock.filter(({ item }) => item.song.trackId === track.id).length;
  const most = Math.max(...pool.map(plays));
  const current = run.items[itemIndex]!;
  const playing = current.kind === 'song' ? byId.get(current.song.trackId) : undefined;
  // Ni la que suena ni las ya elegidas: podrían quedar dos veces seguidas.
  const rested = pool.filter((track) => plays(track) < most && track !== playing && !kept.includes(track));
  const mixed = isTimed(run.blocks[block]!);
  const planned = planSongs(pool, musicSec, mixed ? random : null, {
    first: [...kept, ...(mixed ? shuffled(rested, random) : rested)],
    previous: playing,
  });
  // Lo que no cambió sigue siendo el mismo elemento: su audio ya está preparado.
  const spare = upcoming.map(({ item }) => item);
  return planned.map((song) => {
    const same = spare.findIndex(
      (item) => item.song.trackId === song.track.id && item.cut === song.cut && Math.abs(item.seconds - song.playsSec) < 0.05,
    );
    return same === -1 ? toItem(block, song) : spare.splice(same, 1)[0]!;
  });
}

/** Cambia lo que falta sonar del bloque actual. Lo demás queda igual. */
export function replaceUpcoming(run: RoutineRun, itemIndex: number, upcoming: readonly RunItem[]): RoutineRun {
  const block = run.items[itemIndex]?.block;
  const rest = run.items.slice(itemIndex + 1).filter((item) => item.block !== block);
  return { ...run, items: [...run.items.slice(0, itemIndex + 1), ...upcoming, ...rest] };
}

/** Otra canción para la actividad actual, entre las que menos sonaron en ella. `null` si no hay otra. */
export function otherSong(run: RoutineRun, itemIndex: number, tracks: readonly Track[], random: Random): Track | null {
  const current = run.items[itemIndex];
  if (current?.kind !== 'song') return null;
  const others = songsFor(run.blocks[current.block], tracks).filter(({ id }) => id !== current.song.trackId);
  const heard = run.items.slice(0, itemIndex).flatMap((item) => (item.kind === 'song' && item.block === current.block ? [item.song.trackId] : []));
  const plays = (track: Track) => heard.filter((id) => id === track.id).length;
  const least = Math.min(...others.map(plays));
  return shuffled(others.filter((track) => plays(track) === least), random)[0] ?? null;
}

/** Pone una canción entera justo después de la actual. Si ya iba a sonar más adelante, se adelanta. */
export function insertSong(run: RoutineRun, itemIndex: number, track: Track): { run: RoutineRun; item: SongItem } {
  const { block } = run.items[itemIndex]!;
  const item = toItem(block, { track, playsSec: track.durationSec, cut: false });
  const later = run.items.slice(itemIndex + 1);
  const planned = later.findIndex((other) => other.kind === 'song' && other.block === block && other.song.trackId === track.id);
  const rest = planned === -1 ? later : later.toSpliced(planned, 1);
  return { run: { ...run, items: [...run.items.slice(0, itemIndex + 1), item, ...rest] }, item };
}

/** La misma canción, hasta `seconds`. */
export const cutSong = (item: SongItem, seconds: number): SongItem => ({
  ...item,
  seconds,
  cut: true,
  song: { ...item.song, durationSec: seconds, playsSec: seconds },
});

/** La canción completa, desde su archivo. */
export const wholeSong = (item: SongItem, track: Track): SongItem => toItem(item.block, { track, playsSec: track.durationSec, cut: false });

/**
 * Cierra un bloque antes de tiempo: lo que le quedaba pasa al próximo ritmo o playlist, y
 * el total no cambia. Las finales y el calentamiento no se estiran: si no queda
 * ninguno, el entrenamiento termina antes.
 */
export function carryOver(run: RoutineRun, block: number, leftSec: number): { run: RoutineRun; to: number } {
  const to = run.blocks.findIndex((other, index) => index > block && isTimed(other));
  const blockSec = run.blockSec.map((seconds, index) => (index === block ? Math.max(0, seconds - leftSec) : index === to ? seconds + leftSec : seconds));
  return { run: { ...run, blockSec }, to };
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const secondsOf = (items: readonly RunItem[]) => sum(items.map(({ seconds }) => seconds));

export const firstItemOf = ({ items }: RoutineRun, block: number): number => items.findIndex((item) => item.block === block);

/** Primer elemento del bloque siguiente, o -1 en el último. */
export function nextBlockItem({ items }: RoutineRun, itemIndex: number): number {
  const current = items[itemIndex]?.block ?? -1;
  return items.findIndex((item, index) => index > itemIndex && item.block !== current);
}

export interface RoutinePosition {
  blockIndex: number;
  block: RoutineBlock;
  nextBlock: RoutineBlock | null;
  /** En un descanso, la que acaba de terminar. */
  song: RoutineSong;
  /** Dentro del mismo bloque. */
  nextSong: RoutineSong | null;
  /** Descanso entre dos bailes de una final. */
  resting: boolean;
  /** Tramo de la final que suena; `null` fuera de una final. */
  segment: TimelineSegment | null;
  /** De la canción o del descanso. */
  songRemainingSec: number;
  blockRemainingSec: number;
  blockSec: number;
  elapsedSec: number;
  totalSec: number;
  /** De 0 a 1. Lo salteado cuenta como recorrido. */
  progress: number;
}

/**
 * Un ritmo o el calentamiento avanzan con el reloj (`blockElapsedSec`), suene o no
 * la música; una final, con su audio. `null` si no hay nada que mostrar.
 */
export function routinePosition(run: RoutineRun, itemIndex: number, currentTime: number, blockElapsedSec: number): RoutinePosition | null {
  const { blocks, items, blockSec } = run;
  const item = items[itemIndex];
  const block = item && blocks[item.block];
  if (!item || !block) return null;
  const played = Math.max(0, Math.min(currentTime, item.seconds));
  const budget = blockSec[item.block] ?? 0;
  const inBlock = Math.max(0, Math.min(item.kind === 'final' ? played : blockElapsedSec, budget));
  const elapsedSec = sum(blockSec.slice(0, item.block)) + inBlock;
  const totalSec = sum(blockSec);
  const nextItem = items[nextBlockItem(run, itemIndex)];
  const following = items[itemIndex + 1]?.block === item.block ? items[itemIndex + 1] : undefined;
  const common = {
    blockIndex: item.block,
    block,
    nextBlock: (nextItem && blocks[nextItem.block]) ?? null,
    blockRemainingSec: budget - inBlock,
    blockSec: budget,
    elapsedSec,
    totalSec,
    progress: totalSec > 0 ? elapsedSec / totalSec : 0,
  };
  if (item.kind === 'song') {
    const nextSong = following?.kind === 'song' ? following.song : null;
    return { ...common, song: item.song, nextSong, resting: false, segment: null, songRemainingSec: item.seconds - played };
  }
  const { songs } = item.plan;
  const position = item.timeline && positionAt(item.timeline, currentTime);
  const dance = position?.segment.dance ?? 0;
  const song = songs[dance];
  if (!song) return null;
  return {
    ...common,
    song,
    nextSong: songs[dance + 1] ?? null,
    resting: position?.segment.kind === 'rest',
    segment: position?.segment ?? null,
    songRemainingSec: position?.remainingSec ?? song.playsSec,
  };
}
