import type { DanceId } from './dances';
import { tracksOfDance } from './library';
import { isPlayable, warmupTracks, type RoutineBlock, type RoutinePlan } from './routine';
import { planSimulation, setupSeconds, type Random, type SimulationPlan, type SimulationSong } from './simulation';
import { planSongs } from './songPlan';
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
  | (RunItemBase & { kind: 'song'; song: RoutineSong; cut: boolean })
  /** `timeline` llega al preparar la final. */
  | (RunItemBase & { kind: 'final'; plan: SimulationPlan; timeline: Timeline | null });

export interface RoutineRun {
  blocks: readonly RoutineBlock[];
  items: readonly RunItem[];
}

const toSong = (track: Track, playsSec: number): RoutineSong => ({
  trackId: track.id,
  danceId: track.danceId,
  title: track.title,
  artist: track.artist,
  durationSec: playsSec,
  playsSec,
});

/** Elige las canciones de cada bloque. */
export function planRun({ blocks }: RoutinePlan, tracks: readonly Track[], random: Random = Math.random): RoutineRun {
  const items = blocks.flatMap((block, index): RunItem[] => {
    if (block.kind === 'final') {
      const plan = planSimulation(block.setup, tracks);
      return [{ kind: 'final', block: index, seconds: setupSeconds(block.setup, tracks), plan, timeline: null }];
    }
    const songs =
      block.kind === 'dance'
        ? planSongs(tracksOfDance(tracks, block.danceId).filter(isPlayable), block.durationSec, random)
        : planSongs(warmupTracks(block, tracks), block.durationSec, null);
    return songs.map(({ track, playsSec, cut }) => ({
      kind: 'song',
      block: index,
      seconds: playsSec,
      song: toSong(track, playsSec),
      cut,
    }));
  });
  return { blocks, items };
}

const secondsOf = (items: readonly RunItem[]) => items.reduce((sum, { seconds }) => sum + seconds, 0);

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

/** Todo sale de la posición del audio: no hay temporizadores. `null` si no hay nada que mostrar. */
export function routinePosition(run: RoutineRun, itemIndex: number, currentTime: number): RoutinePosition | null {
  const { blocks, items } = run;
  const item = items[itemIndex];
  const block = item && blocks[item.block];
  if (!item || !block) return null;
  const played = Math.max(0, Math.min(currentTime, item.seconds));
  const elapsedSec = secondsOf(items.slice(0, itemIndex)) + played;
  const totalSec = secondsOf(items);
  const inBlock = items.filter((other) => other.block === item.block);
  const later = items.slice(itemIndex + 1).filter((other) => other.block === item.block);
  const nextItem = items[nextBlockItem(run, itemIndex)];
  const following = later[0];
  const common = {
    blockIndex: item.block,
    block,
    nextBlock: (nextItem && blocks[nextItem.block]) ?? null,
    blockRemainingSec: item.seconds - played + secondsOf(later),
    blockSec: secondsOf(inBlock),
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
