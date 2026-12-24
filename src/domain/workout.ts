import type { DanceId } from './dances';
import type { RunItem } from './routineRun';

export interface Workout {
  id: string;
  startedAt: number;
  /** Lo que sonó de verdad: sin pausas ni partes salteadas. */
  totalSec: number;
  /** Incluye los bailes de las finales; ni descansos ni calentamiento. */
  dances: Partial<Record<DanceId, number>>;
  /** Solo las que llegaron al final. */
  finals: number;
  routineName: string | null;
  /** Terminó sola, sin saltear bloques. */
  completed: boolean;
}

/** Más corto que esto no se guarda: fue una prueba. */
export const MIN_WORKOUT_SEC = 60;

/** Margen entre el reloj y la posición informada. */
const CLOCK_SLACK_SEC = 1;

/**
 * Suma lo que sonó según avanza la posición del audio. Un salto adelanta la
 * posición pero no el reloj: por eso se cuenta, como mucho, el tiempo que pasó.
 * Si iOS suspendió la página, los dos avanzaron y no se pierde nada.
 */
export class WorkoutMeter {
  totalSec = 0;
  finals = 0;
  private readonly dances = new Map<DanceId, number>();
  private position = 0;
  private clock: number;

  constructor(private readonly now: () => number) {
    this.clock = now();
  }

  /** Empieza a sonar otro elemento, o el mismo desde el principio. */
  restart(): void {
    this.position = 0;
    this.clock = this.now();
  }

  /** `sounding`: si venía sonando hasta este momento. */
  advance(item: RunItem, inWarmup: boolean, position: number, sounding: boolean): void {
    const from = this.position;
    const now = this.now();
    const passed = (now - this.clock) / 1000 + CLOCK_SLACK_SEC;
    this.position = position;
    this.clock = now;
    const played = Math.min(position - from, passed);
    if (!sounding || played <= 0) return;
    this.totalSec += played;
    if (inWarmup) return;
    if (item.kind === 'song') this.add(item.song.danceId, played);
    else this.addFinal(item, from, from + played);
  }

  end(item: RunItem, inWarmup: boolean): void {
    this.advance(item, inWarmup, item.seconds, true);
    if (item.kind === 'final') this.finals += 1;
  }

  summary(): Pick<Workout, 'totalSec' | 'dances' | 'finals'> {
    const dances = Object.fromEntries([...this.dances].map(([danceId, seconds]) => [danceId, Math.round(seconds)]));
    return { totalSec: Math.round(this.totalSec), dances, finals: this.finals };
  }

  private addFinal({ plan, timeline }: Extract<RunItem, { kind: 'final' }>, from: number, to: number): void {
    if (!timeline) return;
    for (const { kind, dance, startFrame, endFrame } of timeline.segments) {
      if (kind === 'rest') continue;
      const overlap = Math.min(to, endFrame / timeline.sampleRate) - Math.max(from, startFrame / timeline.sampleRate);
      if (overlap > 0) this.add(plan.songs[dance]?.danceId ?? null, overlap);
    }
  }

  private add(danceId: DanceId | null, seconds: number): void {
    if (danceId) this.dances.set(danceId, (this.dances.get(danceId) ?? 0) + seconds);
  }
}
