import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Collection } from '@/domain/collection';
import type { Profile } from '@/domain/profile';
import type { QueueState } from '@/domain/queue';
import type { RoutineDraft, SavedRoutine } from '@/domain/routine';
import type { Settings } from '@/domain/settings';
import { upgradeDraft, upgradeSetup, type SavedSimulation, type SimulationDrafts } from '@/domain/simulation';
import type { Track } from '@/domain/track';
import { upgradeWorkout, type LegacyWorkout, type Workout } from '@/domain/workout';

export interface AudioFileRow {
  trackId: string;
  blob: Blob;
}

/**
 * Tapa de un tema, aparte de `tracks` para que listar no lea imágenes. La fila
 * con `null` significa "revisado y sin tapa".
 */
export interface CoverRow {
  trackId: string;
  image: Blob | null;
  thumb: Blob | null;
  /** Solo mientras la revisión no terminó: cuántas veces se empezó. */
  tries?: number;
}

export type SettingRow =
  | { key: 'app'; value: Settings }
  | { key: 'simulatorDraft'; value: SimulationDrafts }
  | { key: 'routineDraft'; value: RoutineDraft }
  | { key: 'profile'; value: Profile };

export interface SavedPlayerState {
  key: 'library';
  queue: QueueState;
  currentTime: number;
  rate: number;
  volume: number;
}

/** Tramo ya convertido de una simulación en curso. Se borra al terminarla. */
export interface RenderPartRow {
  renderId: string;
  index: number;
  blob: Blob;
}

export class FinalRoundDatabase extends Dexie {
  tracks!: EntityTable<Track, 'id'>;
  audioFiles!: EntityTable<AudioFileRow, 'trackId'>;
  collections!: EntityTable<Collection, 'id'>;
  settings!: Table<SettingRow, SettingRow['key']>;
  playerState!: EntityTable<SavedPlayerState, 'key'>;
  simulations!: EntityTable<SavedSimulation, 'id'>;
  renderParts!: Table<RenderPartRow, [string, number]>;
  covers!: EntityTable<CoverRow, 'trackId'>;
  routines!: EntityTable<SavedRoutine, 'id'>;
  workouts!: EntityTable<Workout, 'id'>;

  constructor(name = 'finalround') {
    super(name);
    // Para cambiar el esquema: agregar otra versión, sin tocar las anteriores.
    // Sin índices únicos fuera de la clave primaria (fallo de WebKit, ver docs).
    this.version(1).stores({
      tracks: 'id, danceId, fingerprint, createdAt',
      audioFiles: 'trackId',
      collections: 'id, kind, *trackIds',
      settings: 'key',
      playerState: 'key',
      simulations: 'id, createdAt',
    });
    // Solo suma una tabla: los datos de la versión 1 quedan como estaban.
    this.version(2).stores({ renderParts: '[renderId+index], renderId' });
    // También solo suma: las tapas de lo ya importado se buscan después, de a una.
    this.version(3).stores({ covers: 'trackId, tries' });
    // Mismas tablas: sin fade a elección, con sonido en el descanso. Corre una sola vez.
    this.version(4).upgrade(async (transaction) => {
      await transaction.table<SavedSimulation>('simulations').toCollection().modify((saved) => {
        saved.setup = upgradeSetup(saved.setup);
      });
      await transaction.table<SettingRow>('settings').where('key').equals('simulatorDraft').modify((row) => {
        if (row.key !== 'simulatorDraft') return;
        const { drafts } = row.value;
        row.value.drafts = { latin: upgradeDraft(drafts.latin), standard: upgradeDraft(drafts.standard) };
      });
    });
    // Solo suma: rutinas guardadas e historial de entrenamientos.
    this.version(5).stores({ routines: 'id, createdAt', workouts: 'id, startedAt' });
    // Misma tabla, que ahora registra todo lo que suena: a lo anterior le suma el día y de dónde salió.
    this.version(6).upgrade((transaction) =>
      transaction.table<LegacyWorkout>('workouts').toCollection().modify((workout, ref) => {
        ref.value = upgradeWorkout(workout);
      }),
    );
  }
}

export const db = new FinalRoundDatabase();
