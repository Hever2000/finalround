import { needsAnalysis, type HighlightMarks } from '@/domain/highlights';
import type { Track } from '@/domain/track';

/** Ningún Paso Doble dura tanto, y decodificar algo así puede agotar la memoria de un teléfono. */
const MAX_SONG_SEC = 10 * 60;

export interface HighlightFinderDeps {
  getTrack(trackId: string): Promise<Track | undefined>;
  getAudio(trackId: string): Promise<Blob | null>;
  start(trackId: string): Promise<void>;
  save(trackId: string, marks: HighlightMarks | null): Promise<void>;
  /** Rechaza si el archivo no se puede leer. */
  decode(audio: Blob): Promise<Float32Array<ArrayBuffer>>;
  detect(samples: Float32Array<ArrayBuffer>): Promise<HighlightMarks | null>;
}

/** Los Highlights de una canción: los guardados o, si faltan, los busca y los guarda. */
export class HighlightFinder {
  private readonly searching = new Map<string, Promise<HighlightMarks | null>>();

  constructor(private readonly deps: HighlightFinderDeps) {}

  /** `null`: no se reconocen con certeza. Si ya se está buscando, espera ese mismo análisis. */
  find(trackId: string): Promise<HighlightMarks | null> {
    let search = this.searching.get(trackId);
    if (!search) {
      search = this.search(trackId).finally(() => this.searching.delete(trackId));
      this.searching.set(trackId, search);
    }
    return search;
  }

  private async search(trackId: string): Promise<HighlightMarks | null> {
    const track = await this.deps.getTrack(trackId);
    if (!track) return null;
    if (!needsAnalysis(track.highlights)) return track.highlights?.status === 'found' ? track.highlights.marks : null;
    const audio = await this.deps.getAudio(trackId);
    if (!audio) return null;
    await this.deps.start(trackId);
    const marks = track.durationSec > MAX_SONG_SEC ? null : await this.analyze(audio);
    await this.deps.save(trackId, marks);
    return marks;
  }

  /** Un archivo ilegible no tiene Highlights. Si falla el análisis en sí, rechaza: queda para otro intento. */
  private async analyze(audio: Blob): Promise<HighlightMarks | null> {
    const samples = await this.deps.decode(audio).catch(() => null);
    return samples && this.deps.detect(samples);
  }
}
