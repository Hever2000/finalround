import { moveInArray } from './collection';
import type { DanceId, Discipline } from './dances';
import { DEFAULT_HIGHLIGHT, endsAtHighlight, needsAnalysis, type HighlightMarks, type HighlightNumber } from './highlights';
import { tracksOfDance } from './library';
import { SILENCE, type RestSound } from './restSound';
import type { Track } from './track';

export { isRestTrackMissing, type RestSound } from './restSound';

export interface SimulationSlot {
  danceId: DanceId;
  trackId: string | null;
  /** En un Paso Doble no se usa: termina con el Highlight elegido. */
  durationSec: number;
}

export interface SimulationSetup {
  discipline: Discipline;
  /** Un baile por lugar, en el orden en que suenan. */
  slots: SimulationSlot[];
  restSec: number;
  restSound: RestSound;
  /** Con cuál termina el Paso Doble, sea cual sea la canción. */
  highlight: HighlightNumber;
}

/** Como se guardaba hasta la 0.1: con fade a elección y descansos siempre mudos. */
export type LegacySetup = Omit<SimulationSetup, 'restSound' | 'highlight'> & { fadeSec?: number };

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
/**
 * Un Paso Doble sin Highlights reconocidos termina por tiempo, como cualquier
 * baile: es el mínimo del reglamento, y nunca una marca inventada.
 */
export const UNKNOWN_HIGHLIGHT_SEC = 90;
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
    highlight: DEFAULT_HIGHLIGHT,
  };
}

export function upgradeSetup({ discipline, slots, restSec }: LegacySetup): SimulationSetup {
  return withHighlight({ discipline, slots, restSec, restSound: SILENCE });
}

/** Lo guardado antes de que el Paso Doble terminara con un Highlight no dice con cuál. */
export function withHighlight(setup: Omit<SimulationSetup, 'highlight'> & { highlight?: HighlightNumber }): SimulationSetup {
  return { ...setup, highlight: setup.highlight ?? DEFAULT_HIGHLIGHT };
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
  return { ...setup, slots: setup.slots.map((slot) => (endsAtHighlight(slot.danceId) ? slot : { ...slot, durationSec })) };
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
  const all = tracksOfDance(tracks, danceId);
  // Si hay con qué, no se sortea un Paso Doble al que no se le reconocen los Highlights.
  const clear = all.filter(({ highlights }) => highlights?.status !== 'unclear');
  const candidates = clear.length > 0 ? clear : all;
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

/** Cuánto suena un baile y desde dónde baja. */
export interface SongEnding {
  /** Hasta dónde se graba, si la canción alcanza. */
  durationSec: number;
  /** Dónde empieza el fade. Si no está, el fade termina junto con el baile. */
  fadeFromSec?: number;
}

/** El fade va después del Highlight, nunca encima. */
export function endAfterHighlight(marks: HighlightMarks, highlight: HighlightNumber): SongEnding {
  const { endSec } = marks[highlight - 1]!;
  return { durationSec: endSec + FADE_SEC, fadeFromSec: endSec };
}

/** `pending`: todavía no se analizó; se resuelve al preparar la final. */
export type HighlightStatus = 'found' | 'unclear' | 'pending';

export interface ResolvedSlot extends SimulationSlot, SongEnding {
  track: Track | null;
  /** Se había elegido una canción que se eliminó o cambió de baile. */
  missing: boolean;
  /** La canción es más corta que el baile: el baile termina con ella. */
  short: boolean;
  playsSec: number;
  /** Solo en un Paso Doble con canción. */
  highlightStatus: HighlightStatus | null;
}

/** Diferencias menores vienen del redondeo de la duración informada. */
const SHORT_TOLERANCE_SEC = 0.05;

function highlightStatus({ highlights }: Track): HighlightStatus {
  if (highlights?.status === 'found') return 'found';
  return needsAnalysis(highlights) ? 'pending' : 'unclear';
}

function resolveEnding({ danceId, durationSec }: SimulationSlot, track: Track | null, highlight: HighlightNumber): SongEnding {
  if (!endsAtHighlight(danceId)) return { durationSec };
  if (track?.highlights?.status === 'found') return endAfterHighlight(track.highlights.marks, highlight);
  // Más corta que eso, la canción termina sola: un fade podría caer sobre su último Highlight.
  const whole = track !== null && track.durationSec <= UNKNOWN_HIGHLIGHT_SEC;
  return { durationSec: UNKNOWN_HIGHLIGHT_SEC, ...(whole && { fadeFromSec: track.durationSec }) };
}

export function resolveSlots(setup: SimulationSetup, tracks: readonly Track[]): ResolvedSlot[] {
  return setup.slots.map((slot) => {
    const track = tracks.find(({ id, danceId }) => id === slot.trackId && danceId === slot.danceId) ?? null;
    const ending = resolveEnding(slot, track, setup.highlight);
    const status = track && endsAtHighlight(slot.danceId) ? highlightStatus(track) : null;
    const ends = track !== null && track.durationSec < ending.durationSec - SHORT_TOLERANCE_SEC;
    return {
      ...slot,
      ...ending,
      track,
      missing: slot.trackId !== null && track === null,
      // Que se termine durante el fade, con el Highlight ya completo, no es quedarse corta.
      short: ends && status !== 'found',
      playsSec: ends ? track.durationSec : ending.durationSec,
      highlightStatus: status,
    };
  });
}

export interface SimulationSong extends SongEnding {
  trackId: string;
  danceId: DanceId;
  title: string;
  artist: string;
  playsSec: number;
  /** Falta analizar la canción: termina con este Highlight si se lo reconoce. */
  pendingHighlight?: HighlightNumber;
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
  const songs = resolveSlots(setup, tracks).flatMap(({ track, danceId, durationSec, playsSec, fadeFromSec, highlightStatus: status }) =>
    track
      ? [{
          trackId: track.id, danceId, title: track.title, artist: track.artist, durationSec, playsSec,
          ...(fadeFromSec !== undefined && { fadeFromSec }),
          ...(status === 'pending' && { pendingHighlight: setup.highlight }),
        }]
      : [],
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
