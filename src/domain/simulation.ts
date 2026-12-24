import { moveInArray } from './collection';
import type { DanceId, Discipline } from './dances';
import { tracksOfDance } from './library';
import { SILENCE, type RestSound } from './restSound';
import type { Track } from './track';

export { isRestTrackMissing, type RestSound } from './restSound';

export interface SimulationSlot {
  danceId: DanceId;
  trackId: string | null;
  durationSec: number;
}

export interface SimulationSetup {
  discipline: Discipline;
  /** Un baile por lugar, en el orden en que suenan. */
  slots: SimulationSlot[];
  restSec: number;
  restSound: RestSound;
}

/** Como se guardaba hasta la 0.1: con fade a elección y descansos siempre mudos. */
export type LegacySetup = Omit<SimulationSetup, 'restSound'> & { fadeSec?: number };

/** Lo que se está configurando, sin guardar con nombre. Cada disciplina conserva el suyo. */
export interface SimulationDrafts {
  discipline: Discipline;
  drafts: Record<Discipline, SimulationSetup>;
}

export interface SavedSimulation {
  id: string;
  name: string;
  setup: SimulationSetup;
  createdAt: number;
  updatedAt: number;
}

export interface Limits {
  min: number;
  max: number;
}

export const DURATION_LIMITS: Limits = { min: 5, max: 600 };
export const REST_LIMITS: Limits = { min: 0, max: 600 };
export const DEFAULT_DURATION_SEC = 90;
/** Igual para todas las finales: la música nunca se corta en seco. */
export const FADE_SEC = 5;
export const DEFAULT_REST_SEC = 10;

/** Orden de una final. No es el de la biblioteca: acá Latin empieza con Cha-Cha-Cha. */
export const FINAL_ORDER: Record<Discipline, readonly DanceId[]> = {
  latin: ['chaChaCha', 'samba', 'rumba', 'pasoDoble', 'jive'],
  standard: ['slowWaltz', 'tango', 'vienneseWaltz', 'slowFoxtrot', 'quickstep'],
};

export function clampTo({ min, max }: Limits, value: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function createSetup(discipline: Discipline): SimulationSetup {
  return {
    discipline,
    slots: FINAL_ORDER[discipline].map((danceId) => ({ danceId, trackId: null, durationSec: DEFAULT_DURATION_SEC })),
    restSec: DEFAULT_REST_SEC,
    restSound: SILENCE,
  };
}

export function upgradeSetup({ discipline, slots, restSec }: LegacySetup): SimulationSetup {
  return { discipline, slots, restSec, restSound: SILENCE };
}

/** El descanso por defecto hasta la 0.1. */
const LEGACY_REST_SEC = 30;

/** Un borrador con el descanso de antes pasa al nuevo: nadie lo eligió a propósito. */
export function upgradeDraft(draft: LegacySetup): SimulationSetup {
  const setup = upgradeSetup(draft);
  return setup.restSec === LEGACY_REST_SEC ? { ...setup, restSec: DEFAULT_REST_SEC } : setup;
}

export const createDrafts = (): SimulationDrafts => ({
  discipline: 'latin',
  drafts: { latin: createSetup('latin'), standard: createSetup('standard') },
});

export function editSlot(setup: SimulationSetup, danceId: DanceId, edit: Partial<SimulationSlot>): SimulationSetup {
  return { ...setup, slots: setup.slots.map((slot) => (slot.danceId === danceId ? { ...slot, ...edit } : slot)) };
}

export function applyDurationToAll(setup: SimulationSetup, durationSec: number): SimulationSetup {
  return { ...setup, slots: setup.slots.map((slot) => ({ ...slot, durationSec })) };
}

export function moveSlot(setup: SimulationSetup, from: number, to: number): SimulationSetup {
  return { ...setup, slots: moveInArray(setup.slots, from, to) };
}

/** Repone el orden sin perder canciones ni duraciones. */
export function resetOrder(setup: SimulationSetup): SimulationSetup {
  const order = FINAL_ORDER[setup.discipline];
  return { ...setup, slots: setup.slots.toSorted((a, b) => order.indexOf(a.danceId) - order.indexOf(b.danceId)) };
}

export function isDefaultOrder(setup: SimulationSetup): boolean {
  return setup.slots.every((slot, index) => slot.danceId === FINAL_ORDER[setup.discipline][index]);
}

export type Random = () => number;

/** Solo cuenta `danceId`: estar en una carpeta propia no hace elegible a un tema. */
export function pickRandomTrack(
  tracks: readonly Track[],
  danceId: DanceId,
  random: Random = Math.random,
  currentId: string | null = null,
): Track | null {
  const candidates = tracksOfDance(tracks, danceId);
  // Volver a sortear debe cambiar la canción, si hay con qué.
  const others = candidates.filter((track) => track.id !== currentId);
  const pool = others.length > 0 ? others : candidates;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] ?? null;
}

export function randomizeSlots(setup: SimulationSetup, tracks: readonly Track[], random: Random = Math.random): SimulationSetup {
  return {
    ...setup,
    slots: setup.slots.map((slot) => ({
      ...slot,
      trackId: pickRandomTrack(tracks, slot.danceId, random, slot.trackId)?.id ?? null,
    })),
  };
}

export interface ResolvedSlot extends SimulationSlot {
  track: Track | null;
  /** Se había elegido una canción que se eliminó o cambió de baile. */
  missing: boolean;
  /** La canción es más corta que el baile: el baile termina con ella. */
  short: boolean;
  playsSec: number;
}

/** Diferencias menores vienen del redondeo de la duración informada. */
const SHORT_TOLERANCE_SEC = 0.05;

export function resolveSlots(setup: SimulationSetup, tracks: readonly Track[]): ResolvedSlot[] {
  return setup.slots.map((slot) => {
    const track = tracks.find(({ id, danceId }) => id === slot.trackId && danceId === slot.danceId) ?? null;
    const short = track !== null && track.durationSec < slot.durationSec - SHORT_TOLERANCE_SEC;
    return {
      ...slot,
      track,
      missing: slot.trackId !== null && track === null,
      short,
      playsSec: short ? track.durationSec : slot.durationSec,
    };
  });
}

export interface SimulationSong {
  trackId: string;
  danceId: DanceId;
  title: string;
  artist: string;
  durationSec: number;
  playsSec: number;
}

/** Lo que hace falta para preparar una final. */
export interface SimulationPlan {
  songs: readonly SimulationSong[];
  fadeSec: number;
  restSec: number;
  restSound: RestSound;
}

/** Los lugares sin canción quedan afuera: antes de empezar hay que ver que no falte ninguno. */
export function planSimulation(setup: SimulationSetup, tracks: readonly Track[]): SimulationPlan {
  const songs = resolveSlots(setup, tracks).flatMap(({ track, danceId, durationSec, playsSec }) =>
    track ? [{ trackId: track.id, danceId, title: track.title, artist: track.artist, durationSec, playsSec }] : [],
  );
  return { songs, fadeSec: FADE_SEC, restSec: setup.restSec, restSound: setup.restSound };
}

/** Sin descanso después del último baile. */
export function totalSeconds(danceSeconds: readonly number[], restSec: number): number {
  return danceSeconds.reduce((sum, seconds) => sum + seconds, 0) + restSec * Math.max(0, danceSeconds.length - 1);
}

/** Cuánto dura la final entera. Un lugar sin canción cuenta con el tiempo pedido. */
export function setupSeconds(setup: SimulationSetup, tracks: readonly Track[]): number {
  return totalSeconds(resolveSlots(setup, tracks).map((slot) => slot.playsSec), setup.restSec);
}
