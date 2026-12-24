interface Segment {
  at: number;
  input: number;
  rate: number;
}

/** Tramos viejos que se conservan: `position` puede preguntar por un instante algo anterior. */
const HISTORY = 16;

/** Traduce tiempo del contexto a posición en el tema: la integral de la velocidad. */
export class RateClock {
  private segments: Segment[] = [];

  start(at: number, input: number, rate: number): Segment {
    const segment = { at, input, rate };
    this.segments = [segment];
    return segment;
  }

  /** Cambia la velocidad desde `at`, sin saltar de posición. */
  change(at: number, rate: number): Segment {
    const segment = { at, input: this.positionAt(at), rate };
    this.segments = [...this.segments.filter((item) => item.at < at), segment].slice(-HISTORY);
    return segment;
  }

  get rate(): number {
    return this.segments.at(-1)?.rate ?? 1;
  }

  positionAt(time: number): number {
    const segment = this.segments.findLast((item) => item.at <= time) ?? this.segments[0];
    return segment ? segment.input + (time - segment.at) * segment.rate : 0;
  }
}
