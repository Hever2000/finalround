import type { AudioEngine, AudioSource, PlaybackMonitor, SessionOwner } from '@/core/audio';
import { dayOf, endOfDay, type DayKey } from '@/domain/calendar';
import type { DanceId } from '@/domain/dances';
import { PlaybackMeter, type MeterSink } from '@/domain/playbackMeter';
import type { HeardSong } from '@/domain/soundContent';
import type { FolderTime, Workout, WorkoutSource } from '@/domain/workout';

export interface PracticeDeps {
  engine: Pick<AudioEngine, 'setMonitor'>;
  /** Reemplaza el registro con ese id: guardar de nuevo no duplica. */
  save(workout: Workout): Promise<void>;
  createId(): string;
  now(): number;
  /** Para el conteo de uso: cuánto sonó y desde qué sección, sin decir qué. */
  onHeard?(source: WorkoutSource, seconds: number, from: number, to: number): void;
}

/** Cada cuánto se guarda mientras suena. También al pausar y al ocultarse la app. */
export const SAVE_EVERY_SEC = 15;

export type RecordingSummary = Pick<Workout, 'totalSec' | 'dances' | 'folders' | 'finals' | 'routineName' | 'completed'>;

/** Lo que suena de una vez, con un registro por día. En memoria va sin redondear. */
class Recording {
  readonly parts = new Map<DayKey, Workout>();
  readonly unsaved = new Set<Workout>();
  totalSec = 0;
  completed = false;

  constructor(
    readonly source: WorkoutSource,
    readonly routineName: string | null,
    private readonly createId: () => string,
  ) {}

  /** Una canción que cruza la medianoche suma a los dos días. */
  add(song: HeardSong, seconds: number, from: number, to: number): void {
    this.totalSec += seconds;
    const perMs = to > from ? seconds / (to - from) : 0;
    let start = from;
    for (let midnight = endOfDay(start); midnight < to; midnight = endOfDay(start)) {
      this.addTo(this.partAt(start), song, (midnight - start) * perMs);
      start = midnight;
    }
    this.addTo(this.partAt(start), song, perMs > 0 ? (to - start) * perMs : seconds);
  }

  addPlay({ trackId, title }: HeardSong, at: number): void {
    const part = this.partAt(at);
    part.songs[trackId] = { title, plays: (part.songs[trackId]?.plays ?? 0) + 1 };
    this.unsaved.add(part);
  }

  addFinal(at: number): void {
    const part = this.partAt(at);
    part.finals += 1;
    this.unsaved.add(part);
  }

  /** Cuenta una sola vez, en el día en que terminó. */
  complete(): void {
    const last = [...this.parts.values()].at(-1);
    this.completed = true;
    if (!last) return;
    last.completed = true;
    this.unsaved.add(last);
  }

  summary(): RecordingSummary {
    const parts = [...this.parts.values()];
    const dances: Workout['dances'] = {};
    const folders: Workout['folders'] = {};
    for (const part of parts) {
      addDances(dances, part.dances);
      for (const [id, { name, seconds, playlists, dances: inFolder }] of Object.entries(part.folders)) {
        const folder = (folders[id] ??= { name, seconds: 0, playlists: {}, dances: {} });
        folder.name = name;
        folder.seconds += seconds;
        addDances(folder.dances, inFolder);
        for (const [key, playlist] of Object.entries(playlists)) {
          folder.playlists[key] = { name: playlist.name, seconds: (folder.playlists[key]?.seconds ?? 0) + playlist.seconds };
        }
      }
    }
    return {
      totalSec: Math.round(this.totalSec),
      dances: rounded(dances),
      folders: roundedFolders(folders),
      finals: parts.reduce((sum, { finals }) => sum + finals, 0),
      routineName: this.routineName,
      completed: this.completed,
    };
  }

  private partAt(time: number): Workout {
    const day = dayOf(time);
    let part = this.parts.get(day);
    if (!part) {
      part = {
        id: this.createId(), startedAt: Math.round(time), day, source: this.source,
        totalSec: 0, dances: {}, folders: {}, songs: {}, finals: 0, routineName: this.routineName, completed: false,
      };
      this.parts.set(day, part);
    }
    return part;
  }

  private addTo(part: Workout, { danceId, folder: origin }: HeardSong, seconds: number): void {
    part.totalSec += seconds;
    if (danceId) part.dances[danceId] = (part.dances[danceId] ?? 0) + seconds;
    if (origin) {
      const folder = (part.folders[origin.folderId] ??= { name: '', seconds: 0, playlists: {}, dances: {} });
      folder.name = origin.folderName;
      folder.seconds += seconds;
      if (danceId) folder.dances[danceId] = (folder.dances[danceId] ?? 0) + seconds;
      if (origin.playlist) {
        const { id, name } = origin.playlist;
        folder.playlists[id] = { name, seconds: (folder.playlists[id]?.seconds ?? 0) + seconds };
      }
    }
    this.unsaved.add(part);
  }
}

function addDances(to: Workout['dances'], from: Workout['dances']): void {
  for (const [id, seconds] of Object.entries(from)) to[id as DanceId] = (to[id as DanceId] ?? 0) + seconds;
}

function rounded(dances: Workout['dances']): Workout['dances'] {
  return Object.fromEntries(Object.entries(dances).flatMap(([id, seconds]) => (Math.round(seconds) > 0 ? [[id, Math.round(seconds)]] : [])));
}

/** Segundos enteros que suman lo mismo que el total redondeado: al restarlos no aparece tiempo de la nada. */
function wholeSeconds(values: readonly number[]): number[] {
  let sum = 0;
  return values.map((value) => {
    const before = Math.round(sum);
    sum += value;
    return Math.round(sum) - before;
  });
}

function roundedFolders(folders: Workout['folders']): Workout['folders'] {
  const entries = Object.entries(folders);
  // Cada baile, repartido entre las carpetas.
  const dances = entries.map((): FolderTime['dances'] => ({}));
  for (const danceId of new Set(entries.flatMap(([, folder]) => Object.keys(folder.dances) as DanceId[]))) {
    const seconds = wholeSeconds(entries.map(([, folder]) => folder.dances[danceId] ?? 0));
    for (const [index, value] of seconds.entries()) if (value > 0) dances[index]![danceId] = value;
  }
  return Object.fromEntries(
    entries.map(([id, { name, seconds, playlists }], index) => {
      const listed = Object.entries(playlists);
      const listedSeconds = wholeSeconds(listed.map(([, playlist]) => playlist.seconds));
      return [
        id,
        {
          name,
          seconds: Math.round(seconds),
          playlists: Object.fromEntries(listed.map(([key, playlist], at) => [key, { name: playlist.name, seconds: listedSeconds[at]! }])),
          dances: dances[index]!,
        },
      ];
    }),
  );
}

const toRow = (part: Workout): Workout => ({
  ...part,
  totalSec: Math.round(part.totalSec),
  dances: rounded(part.dances),
  folders: roundedFolders(part.folders),
  songs: structuredClone(part.songs),
});

/**
 * Lleva a la base lo que sonó, desde cualquier sección. Escucha al motor de
 * audio y no a las pantallas: cambiar de una a otra no le afecta.
 */
export class PracticeRecorder {
  private readonly meter: PlaybackMeter;
  /** Uno por sección mientras la app está abierta, más el del entrenamiento en curso. */
  private readonly recordings = new Map<SessionOwner, Recording>();
  private current: Recording | null = null;
  private sinceSave = 0;
  private sounding = false;

  constructor(private readonly deps: PracticeDeps) {
    const sink: MeterSink = {
      heard: (song, seconds, from, to) => {
        this.current?.add(song, seconds, from, to);
        this.sinceSave += seconds;
        if (this.current) deps.onHeard?.(this.current.source, seconds, from, to);
      },
      played: (song, at) => this.current?.addPlay(song, at),
      finalDone: (at) => this.current?.addFinal(at),
    };
    this.meter = new PlaybackMeter(deps.now, sink);
    const monitor: PlaybackMonitor = {
      load: (owner, source: AudioSource, startAt) => {
        this.current = this.recordingOf(owner);
        this.meter.load(source, startAt);
      },
      update: (position, sounding, rate) => {
        this.meter.update(position, sounding, rate);
        const stopped = this.sounding && !sounding;
        this.sounding = sounding;
        if (stopped || this.sinceSave >= SAVE_EVERY_SEC) this.saveQuietly();
      },
      seek: (position) => this.meter.seek(position),
      end: (duration) => {
        this.meter.end(duration);
        this.sounding = false;
        this.saveQuietly();
      },
      unload: () => {
        this.meter.unload();
        this.sounding = false;
        this.saveQuietly();
      },
    };
    deps.engine.setMonitor(monitor);
  }

  /** Empieza un entrenamiento completo: lo que suene en esa sesión va a un registro propio. */
  startRoutine(name: string | null): void {
    this.recordings.set('routine', new Recording('routine', name, this.deps.createId));
  }

  /** Lo que ya sonó del entrenamiento en curso. */
  get routineSec(): number {
    return this.recordings.get('routine')?.totalSec ?? 0;
  }

  /** El resumen y su guardado, que puede fallar por falta de espacio. */
  finishRoutine(completed: boolean): { summary: RecordingSummary; saved: Promise<void> } | null {
    const recording = this.recordings.get('routine');
    if (!recording) return null;
    if (completed) recording.complete();
    // Entero otra vez: un guardado en curso puede fallar después, y ya nadie lo repetiría.
    recording.parts.forEach((part) => recording.unsaved.add(part));
    this.recordings.delete('routine');
    return { summary: recording.summary(), saved: this.saveRecording(recording) };
  }

  /** Lo pendiente de todas las secciones. Si falla, queda para el próximo guardado. */
  async save(): Promise<void> {
    this.sinceSave = 0;
    await Promise.all([...this.recordings.values()].map((recording) => this.saveRecording(recording)));
  }

  /** Se borraron del historial: lo que suene de acá en más va a registros nuevos. */
  forget(ids: ReadonlySet<string>): void {
    for (const { parts, unsaved } of this.recordings.values()) {
      for (const [day, part] of parts) {
        if (!ids.has(part.id)) continue;
        parts.delete(day);
        unsaved.delete(part);
      }
    }
  }

  private recordingOf(owner: SessionOwner): Recording {
    let recording = this.recordings.get(owner);
    if (!recording) {
      recording = new Recording(owner, null, this.deps.createId);
      this.recordings.set(owner, recording);
    }
    return recording;
  }

  private saveQuietly(): void {
    void this.save().catch(() => undefined);
  }

  private async saveRecording({ unsaved }: Recording): Promise<void> {
    // Menos de un segundo no es práctica: queda pendiente por si sigue.
    const parts = [...unsaved].filter(({ totalSec }) => totalSec >= 1);
    parts.forEach((part) => unsaved.delete(part));
    try {
      await Promise.all(parts.map((part) => this.deps.save(toRow(part))));
    } catch (error) {
      parts.forEach((part) => unsaved.add(part));
      throw error;
    }
  }
}
