import { moveInArray, type Collection } from './collection';
import type { DanceId } from './dances';
import { originOf, type Folder, type PlaylistOrigin } from './folder';
import { tracksOfDance } from './library';
import { clampTo, editSlot, resolveSlots, setupSeconds, withHighlight, type Limits, type SimulationDrafts, type SimulationSetup } from './simulation';
import type { Track } from './track';

export interface WarmupBlock {
  id: string;
  kind: 'warmup';
  durationSec: number;
  trackIds: string[];
}

export interface DanceBlock {
  id: string;
  kind: 'dance';
  danceId: DanceId;
  durationSec: number;
}

/** Una playlist propia. Ocupa tiempo igual que un ritmo. */
export interface PlaylistBlock {
  id: string;
  kind: 'playlist';
  /** Los nombres son los de cuando se guardó: solo se ven si la playlist no existe más. */
  origin: PlaylistOrigin;
  /** Sigue a la playlist: lo que se le agregue también suena. Si no, solo las elegidas. */
  whole: boolean;
  /** Las que suenan. `withPlaylistSongs` las pone al día. */
  trackIds: string[];
  durationSec: number;
}

/** Con su propia copia de la configuración: cambiar el simulador no altera la rutina. */
export interface FinalBlock {
  id: string;
  kind: 'final';
  setup: SimulationSetup;
  /** El de la final guardada, si salió de una. */
  name: string | null;
}

/** Los que se reparten el tiempo que dejan los demás. */
export type TimedBlock = DanceBlock | PlaylistBlock;

export type RoutineBlock = WarmupBlock | TimedBlock | FinalBlock;

export interface RoutinePlan {
  totalSec: number;
  /** En el orden en que suenan. */
  blocks: RoutineBlock[];
  /** Hay tiempos ajustados a mano: al cambiar lo disponible se conservan las proporciones. */
  customTimes: boolean;
}

export interface SavedRoutine {
  id: string;
  name: string;
  plan: RoutinePlan;
  createdAt: number;
  updatedAt: number;
}

/** Lo que se está armando. `savedId`: la rutina guardada de la que salió. */
export interface RoutineDraft {
  plan: RoutinePlan;
  savedId: string | null;
}

/** Las finales guardadas antes no dicen con qué Highlight termina el Paso Doble. */
export const withHighlights = (plan: RoutinePlan): RoutinePlan => ({
  ...plan,
  blocks: plan.blocks.map((block) => (block.kind === 'final' ? { ...block, setup: withHighlight(block.setup) } : block)),
});

export const TOTAL_STEP_SEC = 15 * 60;
export const TOTAL_LIMITS: Limits = { min: TOTAL_STEP_SEC, max: 4 * 3600 };
/** Lo mínimo que puede durar un ritmo o una playlist. */
export const MIN_DANCE_SEC = 60;
export const WARMUP_LIMITS: Limits = { min: 60, max: 3600 };
export const DEFAULT_WARMUP_SEC = 5 * 60;
export const MAX_FINALS = 3;
const DEFAULT_TOTAL_SEC = 3600;
/** Más corta que esto, una canción es un archivo dañado o un efecto. */
const MIN_TRACK_SEC = 1;

export const createRoutine = (): RoutinePlan => ({ totalSec: DEFAULT_TOTAL_SEC, blocks: [], customTimes: false });

export const createRoutineDraft = (): RoutineDraft => ({ plan: createRoutine(), savedId: null });

/** Sirve para llenar un bloque: su duración se conoce. */
export const isPlayable = ({ durationSec }: Track): boolean => Number.isFinite(durationSec) && durationSec >= MIN_TRACK_SEC;

/** En segundos enteros, como se muestra. */
export function blockSeconds(block: RoutineBlock, tracks: readonly Track[]): number {
  return block.kind === 'final' ? Math.round(setupSeconds(block.setup, tracks)) : block.durationSec;
}

export interface RoutineBalance {
  usedSec: number;
  /** Lo que queda sin asignar. Negativo: los bloques no entran en el total. */
  spareSec: number;
}

export function routineBalance({ totalSec, blocks }: RoutinePlan, tracks: readonly Track[]): RoutineBalance {
  const usedSec = blocks.reduce((sum, block) => sum + blockSeconds(block, tracks), 0);
  return { usedSec, spareSec: totalSec - usedSec };
}

export const isTimed = (block: RoutineBlock): block is TimedBlock => block.kind === 'dance' || block.kind === 'playlist';

/** Lo que dejan las finales y el calentamiento: es lo que se reparten los ritmos. */
function danceTime(plan: RoutinePlan, tracks: readonly Track[]): number {
  return routineBalance({ ...plan, blocks: plan.blocks.filter((block) => !isTimed(block)) }, tracks).spareSec;
}

/**
 * Divide `total` en proporción a `weights`, en segundos enteros y sin perder
 * ninguno. Nadie baja del mínimo: si no entra, el exceso queda a la vista.
 */
function share(total: number, weights: readonly number[]): number[] {
  if (total <= weights.length * MIN_DANCE_SEC) return weights.map(() => MIN_DANCE_SEC);
  // Ya suma lo justo: recalcular solo agregaría redondeos.
  if (weights.every((weight) => weight >= MIN_DANCE_SEC) && weights.reduce((sum, weight) => sum + weight, 0) === total) return [...weights];
  const atMinimum = new Set<number>();
  for (;;) {
    const free = total - atMinimum.size * MIN_DANCE_SEC;
    const weightSum = weights.reduce((sum, weight, index) => (atMinimum.has(index) ? sum : sum + weight), 0);
    const exact = weights.map((weight, index) => (atMinimum.has(index) ? MIN_DANCE_SEC : (free * weight) / weightSum));
    const short = exact.flatMap((seconds, index) => (seconds < MIN_DANCE_SEC ? [index] : []));
    if (short.length > 0) {
      short.forEach((index) => atMinimum.add(index));
      continue;
    }
    // El margen evita que 299,9999 se convierta en 299.
    const whole = exact.map((seconds) => Math.floor(seconds + 1e-6));
    // Los segundos que no se pueden repartir van a los primeros.
    let extra = total - whole.reduce((sum, seconds) => sum + seconds, 0);
    return whole.map((seconds, index) => (extra > 0 && !atMinimum.has(index) ? (extra--, seconds + 1) : seconds));
  }
}

/** Pone a cada ritmo su duración, en el orden en que suenan. Lo demás no se toca. */
function withDanceTimes(plan: RoutinePlan, seconds: readonly number[]): RoutinePlan {
  let next = 0;
  return { ...plan, blocks: plan.blocks.map((block) => (isTimed(block) ? { ...block, durationSec: seconds[next++]! } : block)) };
}

/**
 * Después de cambiar la configuración: los ritmos ocupan siempre todo el tiempo
 * que les queda, por igual o en las proporciones elegidas a mano.
 */
function settle(plan: RoutinePlan, tracks: readonly Track[]): RoutinePlan {
  const dances = plan.blocks.filter(isTimed);
  // Sin ritmos no queda ninguna proporción que respetar.
  if (dances.length === 0) return { ...plan, customTimes: false };
  const weights = dances.map(({ durationSec }) => (plan.customTimes ? durationSec : 1));
  return withDanceTimes(plan, share(danceTime(plan, tracks), weights));
}

/**
 * Una final puede cambiar de duración sin que nadie la toque: cuando se reconocen
 * los Highlights de su Paso Doble. Los ritmos se ajustan para seguir ocupando el resto.
 */
export function refit(plan: RoutinePlan, tracks: readonly Track[]): RoutinePlan {
  const adjustable = plan.blocks.some(isTimed) && plan.blocks.some(({ kind }) => kind === 'final');
  if (!adjustable || routineBalance(plan, tracks).spareSec === 0) return plan;
  const settled = settle(plan, tracks);
  // Si las finales no entran, no hay ajuste posible.
  return isSamePlan(settled, plan) ? plan : settled;
}

/** Vuelve a los tiempos calculados. */
export function redistribute(plan: RoutinePlan, tracks: readonly Track[]): RoutinePlan {
  return settle({ ...plan, customTimes: false }, tracks);
}

export function setTotal(plan: RoutinePlan, seconds: number, tracks: readonly Track[]): RoutinePlan {
  const totalSec = clampTo(TOTAL_LIMITS, Math.round(seconds / TOTAL_STEP_SEC) * TOTAL_STEP_SEC);
  return settle({ ...plan, totalSec }, tracks);
}

export const toggleDance = (plan: RoutinePlan, danceId: DanceId, tracks: readonly Track[]): RoutinePlan =>
  toggleTimed(plan, { id: danceId, kind: 'dance', danceId, durationSec: 0 }, tracks);

export const playlistBlockId = (playlistId: string): string => `playlist-${playlistId}`;

/** Entra completa; después se pueden elegir sus canciones. */
export const togglePlaylist = (plan: RoutinePlan, origin: PlaylistOrigin, trackIds: readonly string[], tracks: readonly Track[]): RoutinePlan =>
  toggleTimed(plan, { id: playlistBlockId(origin.playlist.id), kind: 'playlist', origin, whole: true, trackIds: [...trackIds], durationSec: 0 }, tracks);

/** Agrega el bloque después de los que ya están, con una parte igual al promedio, o lo quita. */
function toggleTimed(plan: RoutinePlan, added: TimedBlock, tracks: readonly Track[]): RoutinePlan {
  if (plan.blocks.some((block) => block.id === added.id)) return removeBlock(plan, added.id, tracks);
  const dances = plan.blocks.filter(isTimed);
  const durationSec = dances.reduce((sum, block) => sum + block.durationSec, 0) / Math.max(1, dances.length) || MIN_DANCE_SEC;
  const last = plan.blocks.findLastIndex(isTimed);
  const at = last === -1 ? plan.blocks.findIndex((block) => block.kind === 'warmup') + 1 : last + 1;
  const blocks = plan.blocks.toSpliced(at, 0, { ...added, durationSec });
  return settle({ ...plan, blocks }, tracks);
}

/** Qué canciones suenan de una playlist. Los tiempos no cambian. */
export function setPlaylistSongs(plan: RoutinePlan, id: string, { whole, trackIds }: Pick<PlaylistBlock, 'whole' | 'trackIds'>): RoutinePlan {
  const blocks = plan.blocks.map((block) => (block.id === id && block.kind === 'playlist' ? { ...block, whole, trackIds: [...trackIds] } : block));
  return { ...plan, blocks };
}

/**
 * Pone al día cada playlist: sus nombres, su carpeta y las canciones que tiene. Si
 * se borró, queda sin canciones y con el último nombre, para poder avisarlo.
 */
export function withPlaylistSongs(plan: RoutinePlan, folders: readonly Folder[], collections: readonly Collection[]): RoutinePlan {
  if (!plan.blocks.some(({ kind }) => kind === 'playlist')) return plan;
  const blocks = plan.blocks.map((block): RoutineBlock => {
    if (block.kind !== 'playlist') return block;
    const origin = originOf(block.origin.playlist.id, folders, collections);
    const songs = (origin && collections.find(({ id }) => id === origin.playlist.id)?.trackIds) ?? [];
    const trackIds = block.whole ? [...songs] : songs.filter((id) => block.trackIds.includes(id));
    // Siempre con el mismo orden de campos: así se comparan dos planes.
    const { id, kind, whole, durationSec } = block;
    return { id, kind, origin: origin ?? block.origin, whole, trackIds, durationSec };
  });
  return { ...plan, blocks };
}

/**
 * Lo que se guarda de una rutina, con las playlists al día. La que no existe queda como
 * estaba: si vuelve con una copia de seguridad, siguen elegidas las mismas canciones.
 */
export function planToSave(plan: RoutinePlan, folders: readonly Folder[], collections: readonly Collection[]): RoutinePlan {
  const current = withPlaylistSongs(plan, folders, collections);
  const blocks = current.blocks.map((block, index) =>
    block.kind === 'playlist' && !originOf(block.origin.playlist.id, folders, collections) ? plan.blocks[index]! : block,
  );
  return { ...current, blocks };
}

/** Lo agrega al principio o, si ya estaba, lo cambia en su lugar. `null` lo quita. */
export function setWarmup(
  plan: RoutinePlan,
  warmup: Pick<WarmupBlock, 'durationSec' | 'trackIds'> | null,
  tracks: readonly Track[],
): RoutinePlan {
  if (!warmup) return removeBlock(plan, 'warmup', tracks);
  const block: WarmupBlock = {
    id: 'warmup',
    kind: 'warmup',
    durationSec: clampTo(WARMUP_LIMITS, warmup.durationSec),
    trackIds: [...warmup.trackIds],
  };
  const exists = plan.blocks.some(({ kind }) => kind === 'warmup');
  const blocks = exists ? plan.blocks.map((old) => (old.kind === 'warmup' ? block : old)) : [block, ...plan.blocks];
  return settle({ ...plan, blocks }, tracks);
}

export type FinalChoice = Pick<FinalBlock, 'setup' | 'name'>;

export const countFinals = ({ blocks }: RoutinePlan): number => blocks.filter(({ kind }) => kind === 'final').length;

/** Al final de la rutina; después se la puede mover. */
export function addFinal(plan: RoutinePlan, { setup, name }: FinalChoice, tracks: readonly Track[]): RoutinePlan {
  if (countFinals(plan) >= MAX_FINALS) return plan;
  let number = 1;
  while (plan.blocks.some(({ id }) => id === `final-${number}`)) number += 1;
  return settle({ ...plan, blocks: [...plan.blocks, { id: `final-${number}`, kind: 'final', setup, name }] }, tracks);
}

export function replaceFinal(plan: RoutinePlan, id: string, { setup, name }: FinalChoice, tracks: readonly Track[]): RoutinePlan {
  const blocks = plan.blocks.map((block) => (block.id === id && block.kind === 'final' ? { ...block, setup, name } : block));
  return settle({ ...plan, blocks }, tracks);
}

export function removeBlock(plan: RoutinePlan, id: string, tracks: readonly Track[]): RoutinePlan {
  return settle({ ...plan, blocks: plan.blocks.filter((block) => block.id !== id) }, tracks);
}

/** Cambia el orden, nunca los tiempos. */
export function moveBlock(plan: RoutinePlan, from: number, to: number): RoutinePlan {
  return { ...plan, blocks: moveInArray(plan.blocks, from, to) };
}

/** Hasta dónde puede llegar un ritmo, dejándoles el mínimo a los demás. */
export function danceLimits(plan: RoutinePlan, tracks: readonly Track[]): Limits {
  const others = plan.blocks.filter(isTimed).length - 1;
  return { min: MIN_DANCE_SEC, max: Math.max(MIN_DANCE_SEC, danceTime(plan, tracks) - others * MIN_DANCE_SEC) };
}

/**
 * Cambia un ritmo o una playlist y compensa con los demás, en proporción a lo que tenían: la
 * suma no cambia, y el calentamiento y las finales tampoco. Un ritmo solo ocupa
 * siempre todo el tiempo.
 */
export function setBlockDuration(plan: RoutinePlan, id: string, seconds: number, tracks: readonly Track[]): RoutinePlan {
  const dances = plan.blocks.filter(isTimed);
  const at = dances.findIndex((block) => block.id === id);
  if (at === -1 || dances.length < 2 || !Number.isFinite(seconds)) return plan;
  const chosen = clampTo(danceLimits(plan, tracks), seconds);
  const others = dances.toSpliced(at, 1).map(({ durationSec }) => durationSec);
  const times = share(danceTime(plan, tracks) - chosen, others).toSpliced(at, 0, chosen);
  return { ...withDanceTimes(plan, times), customTimes: true };
}

/** `to` es la posición que recibe `moveBlock`; `after`, el bloque que queda justo antes. */
export interface FinalPlace {
  to: number;
  after: RoutineBlock | null;
}

/** Dónde puede ir una final. Antes del calentamiento no se ofrece. */
export function finalPlaces({ blocks }: RoutinePlan, id: string): FinalPlace[] {
  const others = blocks.filter((block) => block.id !== id);
  const places = others.map((after, index) => ({ to: index + 1, after }));
  const first = others[0]?.kind === 'warmup' && blocks[0]?.id !== id ? [] : [{ to: 0, after: null }];
  return [...first, ...places];
}

/** Agrega al final las que falten, o quita las últimas. */
export function setFinals(plan: RoutinePlan, count: number, choice: FinalChoice, tracks: readonly Track[]): RoutinePlan {
  let next = plan;
  while (countFinals(next) < Math.min(count, MAX_FINALS)) next = addFinal(next, choice, tracks);
  while (countFinals(next) > Math.max(count, 0)) next = removeBlock(next, next.blocks.findLast(({ kind }) => kind === 'final')!.id, tracks);
  return next;
}

/** Bailes de una final que no tienen canción. */
export const missingSongs = (setup: SimulationSetup, tracks: readonly Track[]): number =>
  resolveSlots(setup, tracks).filter(({ track }) => track === null).length;

/** Se agregó antes de elegir nada en el simulador: todavía no hay una copia que cuidar. */
export const isUnconfigured = ({ setup, name }: FinalChoice): boolean => name === null && setup.slots.every(({ trackId }) => trackId === null);

/** Elige la canción de un solo baile. Lo demás queda como se copió. */
export function pickFinalSong(plan: RoutinePlan, id: string, danceId: DanceId, trackId: string, tracks: readonly Track[]): RoutinePlan {
  const block = plan.blocks.find((other) => other.id === id);
  if (block?.kind !== 'final') return plan;
  return replaceFinal(plan, id, { setup: editSlot(block.setup, danceId, { trackId }), name: block.name }, tracks);
}

/**
 * Las finales sin configurar toman la del simulador cuando ahí ya están todas las
 * canciones. Las demás no cambian nunca solas, aunque les falte alguna.
 */
export function completeFinals(plan: RoutinePlan, drafts: SimulationDrafts['drafts'], tracks: readonly Track[]): RoutinePlan {
  return plan.blocks.reduce((next, block) => {
    if (block.kind !== 'final' || !isUnconfigured(block)) return next;
    const setup = drafts[block.setup.discipline];
    return missingSongs(setup, tracks) === 0 ? replaceFinal(next, block.id, { setup, name: null }, tracks) : next;
  }, plan);
}

/** Son datos simples, y cada tipo de bloque se arma siempre con el mismo orden de campos. */
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export const isSamePlan = (a: RoutinePlan, b: RoutinePlan): boolean => same([a.totalSec, a.blocks], [b.totalSec, b.blocks]);

export const isSameFinal = (a: FinalChoice, b: FinalChoice): boolean => a.name === b.name && same(a.setup, b.setup);

/** Las que siguen en la biblioteca, en el orden elegido. */
export function listedTracks({ trackIds }: WarmupBlock | PlaylistBlock, tracks: readonly Track[]): Track[] {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  return trackIds.flatMap((id) => byId.get(id) ?? []).filter(isPlayable);
}

export type RoutineProblem =
  /** Ni ritmos, ni playlists, ni finales. */
  | { kind: 'empty' }
  | { kind: 'overTime'; seconds: number }
  | { kind: 'noSongs'; blockId: string; danceId: DanceId }
  /** Está vacía, no se eligió ninguna o se borró. */
  | { kind: 'playlistNoSongs'; blockId: string }
  | { kind: 'warmupNoSongs'; blockId: string }
  /** `missing`: bailes de la final sin canción. */
  | { kind: 'finalIncomplete'; blockId: string; missing: number };

/** Lo que impide empezar. Que sobre tiempo no lo impide. */
export function routineProblems(plan: RoutinePlan, tracks: readonly Track[]): RoutineProblem[] {
  const problems: RoutineProblem[] = [];
  if (plan.blocks.every(({ kind }) => kind === 'warmup')) problems.push({ kind: 'empty' });
  const { spareSec } = routineBalance(plan, tracks);
  if (spareSec < 0) problems.push({ kind: 'overTime', seconds: -spareSec });
  for (const block of plan.blocks) {
    if (block.kind === 'dance') {
      if (!tracksOfDance(tracks, block.danceId).some(isPlayable)) {
        problems.push({ kind: 'noSongs', blockId: block.id, danceId: block.danceId });
      }
    } else if (block.kind !== 'final') {
      const kind = block.kind === 'warmup' ? 'warmupNoSongs' : 'playlistNoSongs';
      if (listedTracks(block, tracks).length === 0) problems.push({ kind, blockId: block.id });
    } else {
      const missing = missingSongs(block.setup, tracks);
      if (missing > 0) problems.push({ kind: 'finalIncomplete', blockId: block.id, missing });
    }
  }
  return problems;
}
