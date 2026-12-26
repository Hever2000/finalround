import type { Collection } from './collection';
import { DANCES } from './dances';
import { HIGHLIGHT_NUMBERS } from './highlights';
import { withHighlights, type SavedRoutine } from './routine';
import { LANGUAGES, type Settings } from './settings';
import { withHighlight, type SavedSimulation } from './simulation';
import type { Track } from './track';
import type { Workout } from './workout';

/**
 * Versión de la base que describe la copia. Si la base cambia, hay que subirla y
 * convertir acá las copias anteriores, igual que hace `upgrade` en database.ts.
 */
export const SCHEMA_VERSION = 7;
/** La 6 solo se distingue en que sus finales no dicen con qué Highlight termina el Paso Doble. */
const OLDEST_VERSION = 6;

const FORMAT = 'finalround-backup';

/** Lo que se guarda de la biblioteca, sin los archivos. */
export interface LibraryData {
  tracks: Track[];
  collections: Collection[];
  simulations: SavedSimulation[];
  routines: SavedRoutine[];
  workouts: Workout[];
  /** `null`: nunca se eligieron. */
  settings: Settings | null;
}

export interface BackupManifest extends Omit<LibraryData, 'tracks'> {
  format: typeof FORMAT;
  schemaVersion: number;
  createdAt: number;
  /** `file`: dónde está el audio dentro de la copia. */
  tracks: (Track & { file: string })[];
  profile: { name: string; description: string; photo: { file: string; mime: string } | null } | null;
}

export function createManifest(data: Omit<BackupManifest, 'format' | 'schemaVersion'>): BackupManifest {
  return { format: FORMAT, schemaVersion: SCHEMA_VERSION, ...data };
}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isTexts = (value: unknown): boolean => Array.isArray(value) && value.every(isText);
const isRows = (value: unknown, check: (row: Row) => boolean): boolean =>
  Array.isArray(value) && value.every((row) => isRow(row) && check(row));
const isDance = (value: unknown): boolean => DANCES.some(({ id }) => id === value);
const isNamed = (row: Row): boolean => isText(row.id) && isText(row.name) && isNumber(row.createdAt) && isNumber(row.updatedAt);

const isTrack = (row: Row): boolean =>
  [row.id, row.title, row.artist, row.album, row.fingerprint, row.file].every(isText) &&
  [row.durationSec, row.sizeBytes, row.createdAt, row.updatedAt].every(isNumber) &&
  isText(row.mime) && row.mime.startsWith('audio/') &&
  typeof row.favorite === 'boolean' &&
  (row.danceId === null || isDance(row.danceId)) &&
  (row.bpm === null || isNumber(row.bpm));

const isCollection = (row: Row): boolean =>
  isNamed(row) && (row.kind === 'folder' || row.kind === 'playlist') && isTexts(row.trackIds);

const isSetup = (value: unknown): boolean =>
  isRow(value) &&
  (value.discipline === 'latin' || value.discipline === 'standard') &&
  isNumber(value.restSec) &&
  isRow(value.restSound) && isText(value.restSound.kind) &&
  (value.highlight === undefined || HIGHLIGHT_NUMBERS.some((number) => number === value.highlight)) &&
  isRows(value.slots, (slot) => isDance(slot.danceId) && isNumber(slot.durationSec) && (slot.trackId === null || isText(slot.trackId)));

const isBlock = (block: Row): boolean => {
  if (!isText(block.id)) return false;
  if (block.kind === 'final') return isSetup(block.setup);
  return isNumber(block.durationSec) && (block.kind === 'warmup' ? isTexts(block.trackIds) : block.kind === 'dance' && isDance(block.danceId));
};

const isRoutine = (row: Row): boolean =>
  isNamed(row) && isRow(row.plan) && isNumber(row.plan.totalSec) && isRows(row.plan.blocks, isBlock);

const isWorkout = (row: Row): boolean =>
  isText(row.id) && isText(row.day) && isText(row.source) &&
  isNumber(row.startedAt) && isNumber(row.totalSec) && isNumber(row.finals) &&
  isRow(row.dances) && Object.entries(row.dances).every(([id, seconds]) => isDance(id) && isNumber(seconds)) &&
  isRow(row.songs) && Object.values(row.songs).every((song) => isRow(song) && isText(song.title) && isNumber(song.plays));

const isSettings = (value: unknown): boolean =>
  value === null ||
  (isRow(value) &&
    (value.theme === 'dark' || value.theme === 'light') &&
    (value.language === 'auto' || LANGUAGES.some((language) => language === value.language)));

const isProfile = (value: unknown): boolean =>
  value === null ||
  (isRow(value) && isText(value.name) && isText(value.description) &&
    (value.photo === null || (isRow(value.photo) && isText(value.photo.file) && isText(value.photo.mime) && value.photo.mime.startsWith('image/'))));

/**
 * Revisa todo antes de escribir nada: una fila mal formada quedaría en la base y
 * rompería las pantallas cada vez que se abra la app.
 */
export function parseManifest(json: string): BackupManifest | 'invalid' | 'newer' {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return 'invalid';
  }
  if (!isRow(value) || value.format !== FORMAT || !isNumber(value.schemaVersion)) return 'invalid';
  if (value.schemaVersion > SCHEMA_VERSION) return 'newer';
  const valid =
    value.schemaVersion >= OLDEST_VERSION &&
    isRows(value.tracks, isTrack) &&
    isRows(value.collections, isCollection) &&
    isRows(value.simulations, (row) => isNamed(row) && isSetup(row.setup)) &&
    isRows(value.routines, isRoutine) &&
    isRows(value.workouts, isWorkout) &&
    isSettings(value.settings) &&
    isProfile(value.profile);
  return valid ? upgradeManifest(value as unknown as BackupManifest) : 'invalid';
}

/** Lo mismo que hace la versión 7 de la base con lo guardado antes. */
function upgradeManifest(manifest: BackupManifest): BackupManifest {
  return {
    ...manifest,
    schemaVersion: SCHEMA_VERSION,
    simulations: manifest.simulations.map((saved) => ({ ...saved, setup: withHighlight(saved.setup) })),
    routines: manifest.routines.map((saved) => ({ ...saved, plan: withHighlights(saved.plan) })),
  };
}

/** Cambia los ids de canciones donde aparezcan, también como clave. Son UUID: no se confunden con otro texto. */
export function replaceIds<Value>(value: Value, ids: ReadonlyMap<string, string>): Value {
  const visit = (node: unknown): unknown => {
    if (isText(node)) return ids.get(node) ?? node;
    if (Array.isArray(node)) return node.map(visit);
    if (isRow(node)) return Object.fromEntries(Object.entries(node).map(([key, child]) => [ids.get(key) ?? key, visit(child)]));
    return node;
  };
  return visit(value) as Value;
}

/** Lo que la copia sabe de una canción y acá todavía no se eligió. */
export function fillMissing(current: Track, saved: Track): Partial<Track> {
  return {
    ...(current.danceId === null && saved.danceId !== null && { danceId: saved.danceId }),
    ...(!current.favorite && saved.favorite && { favorite: true }),
    ...(current.bpm === null && saved.bpm !== null && { bpm: saved.bpm, bpmSource: saved.bpmSource }),
  };
}

/** Nombre de archivo que aceptan Windows, macOS y los teléfonos, sin repetir los de `used`. */
export function backupFileName({ artist, title, mime }: Track, used: Set<string>): string {
  const base = [artist, title].filter(Boolean).join(' - ')
    // oxlint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 100).trim() || 'audio';
  const extension = mime === 'audio/mpeg' ? 'mp3' : 'wav';
  let name = `${base}.${extension}`;
  for (let copy = 2; used.has(name.toLowerCase()); copy += 1) name = `${base} (${copy}).${extension}`;
  used.add(name.toLowerCase());
  return name;
}
