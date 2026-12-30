import { create } from 'zustand';
import { analyzeFile, type FileOutcome, type FileProblem, type FileProgress } from '@/core/bpm';
import { getAudioBlob } from '@/core/db';
import { importTracks, type ImportFailure } from '@/core/import';
import { countUse } from '@/core/usage';
import type { DanceId } from '@/domain/dances';
import { searchRange } from '@/domain/tempo';
import type { Track } from '@/domain/track';
import { useBpmStore } from './bpmStore';
import { saveTempo, type SavedTempo, type Tempo } from './saveTempo';

export type AnalysisSource =
  | { kind: 'track'; trackId: string; title: string; hasDance: boolean }
  /** Archivo suelto: queda solo en memoria, salvo que se agregue a la biblioteca. */
  | { kind: 'file'; file: File; title: string };

interface FileState {
  source: AnalysisSource | null;
  /** `waiting`: falta que la persona diga qué baile es. Sin eso no se sabe la octava. */
  phase: 'idle' | 'waiting' | 'running';
  progress: FileProgress;
  outcome: FileOutcome | { kind: 'problem'; problem: FileProblem | 'missing'; format?: string } | null;
  /** Distingue un resultado del siguiente, aunque sea la misma canción. */
  run: number;
}

const EMPTY = { source: null, phase: 'idle', progress: null, outcome: null } as const;

/** Global: el resultado sigue ahí al volver a la pantalla. */
export const useFileAnalysis = create<FileState>(() => ({ ...EMPTY, run: 0 }));

let abort: AbortController | null = null;

const readSource = (source: AnalysisSource): Promise<Blob | null> =>
  source.kind === 'track' ? getAudioBlob(source.trackId) : Promise.resolve(source.file);

async function start(source: AnalysisSource, danceId: DanceId): Promise<void> {
  abort?.abort();
  const current = new AbortController();
  abort = current;
  useFileAnalysis.setState(({ run }) => ({ source, phase: 'running', progress: null, outcome: null, run: run + 1 }));
  const update = (state: Partial<FileState>) => {
    if (!current.signal.aborted) useFileAnalysis.setState(state);
  };
  try {
    const blob = await readSource(source);
    const outcome = blob
      ? await analyzeFile(blob, searchRange(danceId), current.signal, (progress) => update({ progress }))
      : ({ kind: 'problem', problem: 'missing' } as const);
    update({ phase: 'idle', outcome });
    if (outcome.kind === 'estimate' && !current.signal.aborted) countUse('bpmFile');
  } catch {
    update({ phase: 'idle', outcome: { kind: 'problem', problem: 'failed' } });
  }
}

/** Mide ya si se sabe el baile; si no, espera a que la persona lo elija. */
function request(source: AnalysisSource): void {
  if (useBpmStore.getState().fromSong) useBpmStore.setState({ danceId: null, fromSong: false });
  const { danceId } = useBpmStore.getState();
  if (danceId) {
    void start(source, danceId);
    return;
  }
  abort?.abort();
  useFileAnalysis.setState({ ...EMPTY, source, phase: 'waiting' });
}

export function analyzeTrack(track: Track): void {
  const source: AnalysisSource = { kind: 'track', trackId: track.id, title: track.title, hasDance: track.danceId !== null };
  if (!track.danceId) {
    request(source);
    return;
  }
  // El baile de la canción lo eligió la persona al ordenarla.
  useBpmStore.setState({ danceId: track.danceId, fromSong: true });
  void start(source, track.danceId);
}

export const analyzeLooseFile = (file: File): void => request({ kind: 'file', file, title: file.name });

/** `null` solo a mano, donde el baile es opcional. */
export function chooseDance(danceId: DanceId | null): void {
  useBpmStore.setState({ danceId, fromSong: false });
  const { phase, source } = useFileAnalysis.getState();
  if (danceId && phase === 'waiting' && source) void start(source, danceId);
}

export function cancelAnalysis(): void {
  abort?.abort();
  abort = null;
  useFileAnalysis.setState(EMPTY);
}

/** Agrega el archivo suelto a la biblioteca con su BPM. Si ya estaba, solo guarda el BPM. */
export async function addToLibrary(
  { file, title }: { file: File; title: string },
  danceId: DanceId | null,
  tempo: Tempo,
): Promise<{ added: boolean; saved: SavedTempo } | { failure: ImportFailure; format?: string }> {
  const [result] = await importTracks([file], { danceId, collectionId: null });
  const trackId = result?.status === 'imported' ? result.trackId : result?.existingTrackId;
  if (!trackId) return result?.status === 'failed' ? { failure: result.reason, format: result.format } : { failure: 'unknown' };
  const saved = await saveTempo(trackId, danceId, tempo);
  useFileAnalysis.setState(({ source }) =>
    source?.kind === 'file' && source.file === file ? { source: { kind: 'track', trackId, title, hasDance: danceId !== null } } : {},
  );
  return { added: result?.status === 'imported', saved };
}
