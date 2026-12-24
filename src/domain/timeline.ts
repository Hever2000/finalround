/** Tramo del render, en muestras: los límites son exactos y no acumulan redondeo. */
export interface TimelineSegment {
  kind: 'dance' | 'rest';
  /** Baile que suena o, en un descanso, el que acaba de terminar. */
  dance: number;
  startFrame: number;
  endFrame: number;
}

export interface Timeline {
  sampleRate: number;
  totalFrames: number;
  segments: readonly TimelineSegment[];
}

export interface TimelinePosition {
  index: number;
  segment: TimelineSegment;
  elapsedSec: number;
  remainingSec: number;
}

/** Pasado este punto, "anterior" vuelve al comienzo del baile. */
const RESTART_THRESHOLD_SEC = 3;

export function buildTimeline(danceFrames: readonly number[], restFrames: number, sampleRate: number): Timeline {
  const segments: TimelineSegment[] = [];
  let frame = 0;
  const add = (kind: TimelineSegment['kind'], dance: number, length: number) => {
    segments.push({ kind, dance, startFrame: frame, endFrame: frame + length });
    frame += length;
  };
  danceFrames.forEach((length, dance) => {
    add('dance', dance, length);
    if (restFrames > 0 && dance < danceFrames.length - 1) add('rest', dance, restFrames);
  });
  return { sampleRate, totalFrames: frame, segments };
}

export function positionAt({ segments, sampleRate, totalFrames }: Timeline, seconds: number): TimelinePosition {
  // `currentTime` llega redondeado: sin esto, un salto al inicio de un baile
  // podría leerse como el último instante del tramo anterior.
  const frame = Math.max(0, Math.min(totalFrames, Math.round(seconds * sampleRate)));
  const found = segments.findIndex((segment) => frame < segment.endFrame);
  const index = found === -1 ? segments.length - 1 : found;
  const segment = segments[index]!;
  return {
    index,
    segment,
    elapsedSec: (frame - segment.startFrame) / sampleRate,
    remainingSec: (segment.endFrame - frame) / sampleRate,
  };
}

function startOf({ segments, sampleRate }: Timeline, dance: number): number | null {
  const segment = segments.find((candidate) => candidate.kind === 'dance' && candidate.dance === dance);
  return segment ? segment.startFrame / sampleRate : null;
}

/** Comienzo del baile siguiente, o `null` en el último. */
export function skipTarget(timeline: Timeline, seconds: number): number | null {
  return startOf(timeline, positionAt(timeline, seconds).segment.dance + 1);
}

/** Durante un descanso vuelve al baile que acaba de terminar. */
export function previousTarget(timeline: Timeline, seconds: number): number {
  const { segment, elapsedSec } = positionAt(timeline, seconds);
  const restart = segment.kind === 'rest' || elapsedSec > RESTART_THRESHOLD_SEC;
  return startOf(timeline, restart ? segment.dance : Math.max(0, segment.dance - 1)) ?? 0;
}
