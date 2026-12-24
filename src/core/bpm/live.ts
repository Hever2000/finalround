import type { TempoRange } from '@/domain/tempo';
import { LIVE_WINDOW, stabilize, type LiveTempo, type Reading } from '@/domain/tempoEstimate';
import { MIN_ANALYSIS_SEC, isSilent, readTempo } from './detect';

const BUFFER_SEC = 10;
const STEP_SEC = 1;

/** Guarda los últimos segundos y los analiza una vez por segundo de audio. */
export class LiveAnalyzer {
  private readonly buffer: Float32Array<ArrayBuffer>;
  private filled = 0;
  private sinceAnalysis = 0;
  private history: Reading[] = [];
  private busy = false;

  constructor(
    private readonly sampleRate: number,
    private readonly range: TempoRange,
  ) {
    this.buffer = new Float32Array(Math.round(BUFFER_SEC * sampleRate));
  }

  /** `null` si todavía no toca analizar. Si un análisis se atrasa, se saltea el siguiente. */
  async push(chunk: Float32Array): Promise<LiveTempo | null> {
    const incoming = chunk.length > this.buffer.length ? chunk.subarray(-this.buffer.length) : chunk;
    this.buffer.copyWithin(0, incoming.length);
    this.buffer.set(incoming, this.buffer.length - incoming.length);
    this.filled = Math.min(this.buffer.length, this.filled + incoming.length);
    this.sinceAnalysis += incoming.length;
    if (this.busy || this.sinceAnalysis < STEP_SEC * this.sampleRate || this.filled < MIN_ANALYSIS_SEC * this.sampleRate) return null;
    this.sinceAnalysis = 0;
    this.busy = true;
    try {
      const samples = this.buffer.slice(this.buffer.length - this.filled);
      const reading = isSilent(samples) ? { bpm: null, strength: 0 } : await readTempo(samples, this.sampleRate, this.range);
      this.history = [...this.history, reading].slice(-LIVE_WINDOW);
      return stabilize(this.history);
    } finally {
      this.busy = false;
    }
  }
}
